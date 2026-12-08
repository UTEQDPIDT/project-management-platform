import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { certificationToday, UserRole } from '@repo/types';
import { Certification } from './certification.schema';
import { CreateCertificationDto } from './create-certification.dto';
import { CertificationCatalogService } from './certification-catalog.service';

@Injectable()
export class CertificationsService {
  constructor(
    @InjectModel(Certification.name)
    private readonly certifications: Model<Certification>,
    private readonly catalogs: CertificationCatalogService,
  ) {}

  async create(
    dto: CreateCertificationDto,
    file: Express.Multer.File,
    userId: string,
  ) {
    if (dto.issueDate > certificationToday()) {
      throw new BadRequestException('La fecha de emisión no puede ser futura.');
    }
    if (
      !file.buffer ||
      file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-'
    ) {
      throw new BadRequestException('El archivo debe ser un PDF válido.');
    }

    await this.catalogs.validateSelections(
      dto.academy,
      dto.issuer,
      dto.software,
    );
    const certification = await this.certifications.create({
      ...dto,
      user: userId,
      issueDate: new Date(`${dto.issueDate}T00:00:00.000Z`),
      file: file.buffer,
    });
    return { _id: certification._id };
  }

  findAll(userId: string, role: UserRole) {
    const filter = role === UserRole.ADMIN ? {} : { user: userId };
    return this.certifications
      .find(filter)
      .populate('user', 'givenName familyName type')
      .sort({ createdAt: -1 })
      .exec();
  }

  async getFile(id: string, userId: string, role: UserRole) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Certificación no encontrada.');
    }
    const filter =
      role === UserRole.ADMIN ? { _id: id } : { _id: id, user: userId };
    const certification = await this.certifications
      .findOne(filter)
      .select('+file')
      .exec();
    if (!certification) {
      throw new NotFoundException('Certificación no encontrada.');
    }
    return certification.file;
  }
}
