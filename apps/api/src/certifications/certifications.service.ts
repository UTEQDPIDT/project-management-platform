import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  certificationToday,
  CertificationValidation,
  UserRole,
} from '@repo/types';
import { Certification } from './certification.schema';
import { CreateCertificationDto } from './create-certification.dto';
import { CertificationCatalogService } from './certification-catalog.service';

import { UserType } from '@repo/types';
import { Workbook } from 'exceljs';
import { Readable } from 'stream';
import { isEmail } from 'class-validator';
import { User } from '../schemas/user.schema';
import { CertificationBatch } from './certification-batch.schema';
import {
  BatchCertificationDto,
  IndividualCertificationDto,
} from './create-certification.dto';

@Injectable()
export class CertificationsService {
  constructor(
    @InjectModel(Certification.name)
    private readonly certifications: Model<Certification>,
    @InjectModel(CertificationBatch.name)
    private readonly batches: Model<CertificationBatch>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly catalogs: CertificationCatalogService,
  ) {}

  private async actor(userId: string, role: UserRole, write = false) {
    const user = await this.users.findById(userId).exec();
    if (!user) throw new ForbiddenException();
    if (
      role !== UserRole.ADMIN &&
      (write
        ? user.type !== UserType.MAESTRO
        : ![UserType.MAESTRO, UserType.ESTUDIANTE].includes(user.type))
    ) {
      throw new ForbiddenException('No tienes acceso a certificaciones.');
    }
    return user;
  }

  private async requireValidator(userId: string) {
    const user = await this.users.findById(userId).exec();
    if (!user?.canValidateElements) {
      throw new ForbiddenException(
        'No tienes permiso para validar certificaciones.',
      );
    }
  }

  private async validate(
    dto: CreateCertificationDto,
    file?: Express.Multer.File,
  ) {
    if (dto.issueDate > certificationToday())
      throw new BadRequestException('La fecha de emisión no puede ser futura.');
    if (file) this.validatePdf(file);
    await this.catalogs.validateSelections(
      dto.academy,
      dto.issuer,
      dto.software,
    );
  }

  private validatePdf(file: Express.Multer.File) {
    if (
      !file.buffer ||
      file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-' ||
      file.size > 5 * 1024 * 1024 ||
      file.mimetype !== 'application/pdf'
    ) {
      throw new BadRequestException(
        'El archivo debe ser un PDF válido de hasta 5 MiB.',
      );
    }
  }

  private filter(user: User, userId: string, role: UserRole) {
    if (role === UserRole.ADMIN) return {};
    if (user.type === UserType.MAESTRO)
      return {
        $or: [
          { createdBy: userId },
          { advisor: userId, createdBy: { $exists: false } },
          { user: userId },
        ],
      };
    return {
      $or: [
        { studentEmail: user.email.trim().toLowerCase() },
        { user: userId, studentEmail: { $exists: false } },
      ],
    };
  }

  private async advisorId(id: string | undefined, defaultId: string) {
    if (!id || id === defaultId) return defaultId;
    if (
      !Types.ObjectId.isValid(id) ||
      !(await this.users.findById(id).exec())
    ) {
      throw new BadRequestException('Asesor no encontrado.');
    }
    return id;
  }

  async create(
    dto: IndividualCertificationDto,
    file: Express.Multer.File | undefined,
    userId: string,
    role: UserRole,
  ) {
    await this.actor(userId, role, true);
    await this.validate(dto, file);
    if (!dto.studentName.trim() || dto.group !== undefined)
      throw new BadRequestException('Datos de estudiante inválidos.');
    const { advisorId, ...fields } = dto;
    const advisor = await this.advisorId(advisorId, userId);
    const certification = await this.certifications.create({
      ...fields,
      studentEmail: dto.studentEmail.trim().toLowerCase(),
      studentName: dto.studentName.trim(),
      advisor,
      createdBy: userId,
      issueDate: new Date(`${dto.issueDate}T00:00:00.000Z`),
      status: file ? 'completed' : 'requested',
      ...(file ? { file: file.buffer } : {}),
    });
    return { _id: certification._id };
  }

  async createBatch(
    dto: BatchCertificationDto,
    file: Express.Multer.File,
    userId: string,
    role: UserRole,
  ) {
    const user = await this.actor(userId, role, true);
    await this.validate(dto);
    const advisor = await this.advisorId(dto.advisorId, userId);
    if (!dto.group.trim())
      throw new BadRequestException('El grupo es obligatorio.');
    if (
      !file ||
      file.size > 5 * 1024 * 1024 ||
      !/\.(csv|xlsx)$/i.test(file.originalname)
    )
      throw new BadRequestException(
        'Selecciona un archivo CSV o XLSX de hasta 5 MiB.',
      );
    const workbook = new Workbook();
    let worksheet;
    try {
      worksheet = /\.csv$/i.test(file.originalname)
        ? await workbook.csv.read(Readable.from(file.buffer))
        : (await workbook.xlsx.load(file.buffer as never)).worksheets[0];
    } catch {
      throw new BadRequestException(
        'No se pudo leer el archivo de estudiantes.',
      );
    }
    if (!worksheet || worksheet.rowCount > 1001)
      throw new BadRequestException(
        'El archivo debe contener hasta 1000 estudiantes.',
      );
    const headers = [1, 2].map((column) =>
      String(worksheet.getRow(1).getCell(column).value ?? '')
        .trim()
        .toLowerCase(),
    );
    const emailColumn = headers.indexOf('email') + 1;
    const nameColumn = headers.indexOf('name') + 1;
    if (!emailColumn || !nameColumn || worksheet.columnCount !== 2)
      throw new BadRequestException(
        'El archivo debe contener únicamente las columnas email y name.',
      );
    const students: { studentEmail: string; studentName: string }[] = [];
    const emails = new Set<string>();
    for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber++) {
      const row = worksheet.getRow(rowNumber);
      const studentEmail = String(row.getCell(emailColumn).text ?? '')
        .trim()
        .toLowerCase();
      const studentName = String(row.getCell(nameColumn).text ?? '').trim();
      if (!studentEmail && !studentName) continue;
      if (
        !isEmail(studentEmail) ||
        studentEmail.length > 200 ||
        !studentName ||
        studentName.length > 200 ||
        emails.has(studentEmail)
      )
        throw new BadRequestException(
          `Estudiante inválido o duplicado en la fila ${rowNumber}.`,
        );
      emails.add(studentEmail);
      students.push({ studentEmail, studentName });
    }
    if (!students.length)
      throw new BadRequestException('El archivo no contiene estudiantes.');
    const issueDate = new Date(`${dto.issueDate}T00:00:00.000Z`);
    const batch = await this.batches.create({
      createdBy: userId,
      academy: dto.academy,
      issuer: dto.issuer,
      software: dto.software,
      issueDate,
      group: dto.group.trim(),
      division: user.division,
      educationalProgram: user.educationalProgram,
    });
    try {
      await this.certifications.insertMany(
        students.map((student) => ({
          ...student,
          advisor,
          createdBy: userId,
          batch: batch._id,
          academy: dto.academy,
          issuer: dto.issuer,
          software: dto.software,
          level: dto.level,
          issueDate,
          status: 'requested',
        })),
      );
    } catch (error) {
      await this.certifications.deleteMany({ batch: batch._id });
      await this.batches.deleteOne({ _id: batch._id });
      throw error;
    }
    return { _id: batch._id, count: students.length };
  }

  async findAll(userId: string, role: UserRole) {
    const user = await this.actor(userId, role);
    return this.list(this.filter(user, userId, role));
  }

  async findAllForValidation(userId: string) {
    await this.requireValidator(userId);
    return this.list({});
  }

  private async list(filter: Record<string, unknown>) {
    const records = await this.certifications
      .find(filter)
      .populate('advisor', 'givenName familyName type')
      .populate('user', 'givenName familyName type email')
      .populate('batch', 'group')
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return records.map((record) => ({
      ...record,
      advisor: record.advisor ?? record.user ?? null,
      studentEmail:
        record.studentEmail ??
        (record.user as unknown as User | undefined)?.email ??
        '',
      studentName:
        record.studentName ??
        (record.user
          ? `${(record.user as unknown as User).givenName} ${(record.user as unknown as User).familyName}`
          : ''),
      status: record.status ?? (record.user ? 'completed' : 'requested'),
      validationStatus:
        record.validationStatus ?? CertificationValidation.UNDER_REVIEW,
    }));
  }

  async getFile(id: string, userId: string, role: UserRole) {
    const user = await this.actor(userId, role);
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Certificación no encontrada.');
    const certification = await this.certifications
      .findOne({ _id: id, ...this.filter(user, userId, role) })
      .select('+file')
      .exec();
    if (!certification?.file)
      throw new NotFoundException('Archivo no encontrado.');
    return certification.file;
  }

  async getFileForValidation(id: string, userId: string) {
    await this.requireValidator(userId);
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Certificación no encontrada.');
    const certification = await this.certifications
      .findOne({ _id: id })
      .select('+file')
      .exec();
    if (!certification?.file)
      throw new NotFoundException('Archivo no encontrado.');
    return certification.file;
  }

  async setValidation(id: string, userId: string, validated: boolean) {
    await this.requireValidator(userId);
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Certificación no encontrada.');
    const current = validated
      ? { $in: [CertificationValidation.UNDER_REVIEW, null] }
      : CertificationValidation.VALIDATED;
    const result = await this.certifications
      .findOneAndUpdate(
        { _id: id, validationStatus: current },
        {
          validationStatus: validated
            ? CertificationValidation.VALIDATED
            : CertificationValidation.UNDER_REVIEW,
          validatedBy: validated ? userId : null,
          validatedAt: validated ? new Date() : null,
        },
        { new: true },
      )
      .exec();
    if (!result)
      throw new NotFoundException(
        'Certificación no encontrada o ya actualizada.',
      );
    return { _id: result._id, validationStatus: result.validationStatus };
  }

  async update(
    id: string,
    dto: IndividualCertificationDto,
    file: Express.Multer.File | undefined,
    userId: string,
    role: UserRole,
  ) {
    const user = await this.actor(userId, role, true);
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Certificación no encontrada.');
    await this.validate(dto, file);
    if (
      !dto.studentName.trim() ||
      (dto.group !== undefined && !dto.group.trim())
    )
      throw new BadRequestException('Datos de estudiante o grupo inválidos.');
    const { group, advisorId, ...fields } = dto;
    const advisor = advisorId
      ? await this.advisorId(advisorId, userId)
      : undefined;
    let legacyCreator: Types.ObjectId | undefined;
    if (advisor) {
      const current = await this.certifications
        .findOne({ _id: id, ...this.filter(user, userId, role) })
        .exec();
      if (!current) throw new NotFoundException('Certificación no encontrada.');
      if (!current.createdBy) legacyCreator = current.advisor ?? current.user;
    }
    const result = await this.certifications
      .findOneAndUpdate(
        {
          _id: id,
          ...this.filter(user, userId, role),
          ...(group !== undefined
            ? { batch: { $exists: true, $ne: null } }
            : {}),
        },
        {
          ...fields,
          ...(advisor ? { advisor } : {}),
          ...(legacyCreator ? { createdBy: legacyCreator } : {}),
          studentEmail: dto.studentEmail.trim().toLowerCase(),
          studentName: dto.studentName.trim(),
          issueDate: new Date(`${dto.issueDate}T00:00:00.000Z`),
          validationStatus: CertificationValidation.UNDER_REVIEW,
          validatedBy: null,
          validatedAt: null,
          ...(file ? { file: file.buffer, status: 'completed' } : {}),
        },
        { new: true, runValidators: true },
      )
      .exec();
    if (!result) throw new NotFoundException('Certificación no encontrada.');
    if (group !== undefined) {
      const changed = await this.batches
        .updateOne(
          { _id: result.batch, group: { $ne: group.trim() } },
          { group: group.trim() },
        )
        .exec();
      if (changed.modifiedCount) {
        await this.certifications.updateMany(
          { batch: result.batch },
          {
            validationStatus: CertificationValidation.UNDER_REVIEW,
            validatedBy: null,
            validatedAt: null,
          },
        );
      }
    }
    return { _id: result._id };
  }

  async remove(id: string, userId: string, role: UserRole) {
    const user = await this.actor(userId, role, true);
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Certificación no encontrada.');
    const result = await this.certifications
      .findOneAndDelete({ _id: id, ...this.filter(user, userId, role) })
      .exec();
    if (!result) throw new NotFoundException('Certificación no encontrada.');
    return { deleted: true };
  }

  async uploadBatchFiles(
    batchId: string,
    files: Express.Multer.File[],
    userId: string,
    role: UserRole,
  ) {
    await this.actor(userId, role, true);
    if (!Types.ObjectId.isValid(batchId))
      throw new NotFoundException('Lote no encontrado.');
    const batch = await this.batches
      .findOne({
        _id: batchId,
        ...(role === UserRole.ADMIN ? {} : { createdBy: userId }),
      })
      .exec();
    if (!batch) throw new NotFoundException('Lote no encontrado.');
    if (
      !files?.length ||
      files.reduce((total, file) => total + file.size, 0) > 25 * 1024 * 1024
    )
      throw new BadRequestException(
        'Selecciona archivos PDF con un tamaño total máximo de 25 MiB.',
      );
    const records = await this.certifications.find({ batch: batchId }).exec();
    const assignments: { id: Types.ObjectId; file: Buffer }[] = [];
    const matched = new Set<string>();
    for (const file of files) {
      this.validatePdf(file);
      const name = file.originalname
        .match(/^([^@\\/]+)\.pdf$/i)?.[1]
        ?.toLowerCase();
      const matches = records.filter(
        (record) => record.studentEmail?.split('@')[0]?.toLowerCase() === name,
      );
      if (!name || matches.length !== 1 || matched.has(name))
        throw new BadRequestException(
          `No se puede asignar ${file.originalname}: matrícula ausente, duplicada o ambigua.`,
        );
      matched.add(name);
      assignments.push({
        id: matches[0]._id as Types.ObjectId,
        file: file.buffer,
      });
    }
    await this.certifications.bulkWrite(
      assignments.map(({ id, file }) => ({
        updateOne: {
          filter: { _id: id, batch: batchId },
          update: {
            $set: {
              file,
              status: 'completed',
              validationStatus: CertificationValidation.UNDER_REVIEW,
              validatedBy: null,
              validatedAt: null,
            },
          },
        },
      })),
    );
    return { count: assignments.length };
  }
}
