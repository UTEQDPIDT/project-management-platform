import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CertificationValidation, UserRole, UserType } from '@repo/types';
import { Workbook } from 'exceljs';
import { Types } from 'mongoose';
import { CertificationsService } from './certifications.service';

describe('CertificationsService', () => {
  const query = {
    populate: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };
  const certifications = {
    create: jest.fn(),
    insertMany: jest.fn(),
    find: jest.fn().mockReturnValue(query),
    findOne: jest.fn().mockReturnValue(query),
    findOneAndUpdate: jest.fn().mockReturnValue(query),
    findOneAndDelete: jest.fn().mockReturnValue(query),
    deleteMany: jest.fn(),
    updateMany: jest.fn(),
    bulkWrite: jest.fn(),
  };
  const batches = {
    create: jest.fn(),
    findOne: jest.fn().mockReturnValue(query),
    deleteOne: jest.fn(),
    updateOne: jest.fn().mockReturnValue(query),
  };
  const users = { findById: jest.fn().mockReturnValue({ exec: jest.fn() }) };
  const catalogs = { validateSelections: jest.fn() };
  const dto = {
    academy: 'Siemens',
    issuer: 'PLM del Norte',
    software: 'Solid Edge',
    level: '1' as const,
    issueDate: '2024-02-29',
    studentName: 'Ana',
    studentEmail: 'ANA@uteq.edu.mx',
  };
  const batchDto = {
    academy: dto.academy,
    issuer: dto.issuer,
    software: dto.software,
    level: dto.level,
    issueDate: dto.issueDate,
    group: 'A',
  };
  const pdf = {
    buffer: Buffer.from('%PDF-1.4'),
    mimetype: 'application/pdf',
    size: 8,
    originalname: '123.pdf',
  } as Express.Multer.File;
  const batchId = new Types.ObjectId();
  let service: CertificationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    users.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        type: UserType.MAESTRO,
        email: 'teacher@uteq.edu.mx',
        division: 'division-id',
        educationalProgram: 'program-id',
      }),
    });
    catalogs.validateSelections.mockResolvedValue(undefined);
    certifications.create.mockResolvedValue({ _id: 'cert-id' });
    batches.create.mockResolvedValue({ _id: batchId });
    certifications.insertMany.mockResolvedValue([]);
    service = new CertificationsService(
      certifications as never,
      batches as never,
      users as never,
      catalogs as never,
    );
  });

  it('creates requested and completed individual certifications for the authenticated advisor', async () => {
    await service.create(dto, undefined, 'teacher', UserRole.USER);
    expect(certifications.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        advisor: 'teacher',
        studentEmail: 'ana@uteq.edu.mx',
        status: 'requested',
      }),
    );
    await service.create(dto, pdf, 'teacher', UserRole.USER);
    expect(certifications.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        advisor: 'teacher',
        status: 'completed',
        file: pdf.buffer,
      }),
    );
  });

  it('stores a selected advisor separately from the creator', async () => {
    const advisorId = new Types.ObjectId().toString();
    await service.create(
      { ...dto, advisorId },
      undefined,
      'teacher',
      UserRole.USER,
    );
    expect(users.findById).toHaveBeenCalledWith(advisorId);
    expect(certifications.create).toHaveBeenCalledWith(
      expect.objectContaining({ advisor: advisorId, createdBy: 'teacher' }),
    );
    expect(certifications.create.mock.calls[0][0]).not.toHaveProperty(
      'advisorId',
    );
  });

  it('rejects an advisor that does not exist', async () => {
    users.findById
      .mockReturnValueOnce({
        exec: jest.fn().mockResolvedValue({ type: UserType.MAESTRO }),
      })
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(null) });
    await expect(
      service.create(
        { ...dto, advisorId: new Types.ObjectId().toString() },
        undefined,
        'teacher',
        UserRole.USER,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(certifications.create).not.toHaveBeenCalled();
  });

  it('preserves the original creator when reassigning an older certification', async () => {
    const originalAdvisor = new Types.ObjectId();
    const advisorId = new Types.ObjectId().toString();
    query.exec
      .mockResolvedValueOnce({ advisor: originalAdvisor })
      .mockResolvedValueOnce({ _id: batchId });
    await service.update(
      batchId.toString(),
      { ...dto, advisorId },
      undefined,
      'teacher',
      UserRole.USER,
    );
    expect(certifications.findOneAndUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        advisor: advisorId,
        createdBy: originalAdvisor,
      }),
      expect.anything(),
    );
  });

  it('keeps an older certificate completed after an advisor is assigned', async () => {
    query.exec.mockResolvedValueOnce([
      {
        user: {
          givenName: 'Ana',
          familyName: 'Pérez',
          email: 'ana@uteq.edu.mx',
        },
        advisor: { givenName: 'Docente', familyName: 'Nuevo' },
      },
    ]);
    await expect(service.findAll('admin', UserRole.ADMIN)).resolves.toEqual([
      expect.objectContaining({
        status: 'completed',
        studentEmail: 'ana@uteq.edu.mx',
      }),
    ]);
  });

  it('sets the chosen advisor for every batch registration while preserving the uploader', async () => {
    const advisorId = new Types.ObjectId().toString();
    const buffer = Buffer.from('email,name\n123@uteq.edu.mx,Ana\n');
    await service.createBatch(
      { ...batchDto, advisorId },
      {
        originalname: 'students.csv',
        size: buffer.length,
        buffer,
      } as Express.Multer.File,
      'teacher',
      UserRole.USER,
    );
    expect(batches.create).toHaveBeenCalledWith(
      expect.objectContaining({ createdBy: 'teacher' }),
    );
    expect(certifications.insertMany).toHaveBeenCalledWith([
      expect.objectContaining({ advisor: advisorId, createdBy: 'teacher' }),
    ]);
  });

  it('rejects student writes and invalid PDFs', async () => {
    users.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({
        type: UserType.ESTUDIANTE,
        email: 'ana@uteq.edu.mx',
      }),
    });
    await expect(
      service.create(dto, undefined, 'student', UserRole.USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.create(
        dto,
        { ...pdf, buffer: Buffer.from('not pdf') },
        'teacher',
        UserRole.USER,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(certifications.create).not.toHaveBeenCalled();
  });

  it('rejects student edits, deletes, and batch uploads', async () => {
    users.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        type: UserType.ESTUDIANTE,
        email: 'ana@uteq.edu.mx',
      }),
    });
    await expect(
      service.update(
        batchId.toString(),
        dto,
        undefined,
        'student',
        UserRole.USER,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.remove(batchId.toString(), 'student', UserRole.USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.uploadBatchFiles(
        batchId.toString(),
        [pdf],
        'student',
        UserRole.USER,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(certifications.findOneAndUpdate).not.toHaveBeenCalled();
    expect(certifications.findOneAndDelete).not.toHaveBeenCalled();
    expect(batches.findOne).not.toHaveBeenCalled();
  });

  it('scopes teacher edits and deletes to their own records', async () => {
    query.exec.mockResolvedValue(null);
    await expect(
      service.update(
        batchId.toString(),
        dto,
        undefined,
        'teacher',
        UserRole.USER,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(certifications.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: batchId.toString(),
        $or: [
          { createdBy: 'teacher' },
          { advisor: 'teacher', createdBy: { $exists: false } },
          { user: 'teacher' },
        ],
      }),
      expect.anything(),
      expect.anything(),
    );
    await expect(
      service.remove(batchId.toString(), 'teacher', UserRole.USER),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(certifications.findOneAndDelete).toHaveBeenCalledWith({
      _id: batchId.toString(),
      $or: [
        { createdBy: 'teacher' },
        { advisor: 'teacher', createdBy: { $exists: false } },
        { user: 'teacher' },
      ],
    });
  });

  it('filters teachers by advisor, students by email, and admins by neither', async () => {
    query.exec.mockResolvedValue([]);
    await service.findAll('teacher', UserRole.USER);
    expect(certifications.find).toHaveBeenLastCalledWith({
      $or: [
        { createdBy: 'teacher' },
        { advisor: 'teacher', createdBy: { $exists: false } },
        { user: 'teacher' },
      ],
    });
    users.findById.mockReturnValueOnce({
      exec: jest.fn().mockResolvedValue({
        type: UserType.ESTUDIANTE,
        email: 'ANA@UTEQ.EDU.MX',
      }),
    });
    await service.findAll('student', UserRole.USER);
    expect(certifications.find).toHaveBeenLastCalledWith({
      $or: [
        { studentEmail: 'ana@uteq.edu.mx' },
        { user: 'student', studentEmail: { $exists: false } },
      ],
    });
    await service.findAll('admin', UserRole.ADMIN);
    expect(certifications.find).toHaveBeenLastCalledWith({});
  });

  it('enforces access on file retrieval and returns not found for missing files', async () => {
    query.exec.mockResolvedValue(null);
    await expect(
      service.getFile(batchId.toString(), 'teacher', UserRole.USER),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(certifications.findOne).toHaveBeenCalledWith({
      _id: batchId.toString(),
      $or: [
        { createdBy: 'teacher' },
        { advisor: 'teacher', createdBy: { $exists: false } },
        { user: 'teacher' },
      ],
    });
  });

  it.each(['csv', 'xlsx'])(
    'imports %s rows into a batch using the teacher profile',
    async (extension) => {
      let buffer: Buffer;
      if (extension === 'csv')
        buffer = Buffer.from(
          'email,name\n123@uteq.edu.mx,Ana\n456@uteq.edu.mx,Luis\n',
        );
      else {
        const workbook = new Workbook();
        const sheet = workbook.addWorksheet('Students');
        sheet.addRow(['name', 'email']);
        sheet.addRow(['Ana', '123@uteq.edu.mx']);
        sheet.addRow(['Luis', '456@uteq.edu.mx']);
        buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      }
      await expect(
        service.createBatch(
          batchDto,
          {
            originalname: `students.${extension}`,
            size: buffer.length,
            buffer,
          } as Express.Multer.File,
          'teacher',
          UserRole.USER,
        ),
      ).resolves.toEqual({ _id: batchId, count: 2 });
      expect(batches.create).toHaveBeenCalledWith(
        expect.objectContaining({
          createdBy: 'teacher',
          division: 'division-id',
          educationalProgram: 'program-id',
          group: 'A',
        }),
      );
      expect(certifications.insertMany).toHaveBeenCalledWith([
        expect.objectContaining({
          studentEmail: '123@uteq.edu.mx',
          studentName: 'Ana',
          advisor: 'teacher',
          batch: batchId,
          status: 'requested',
        }),
        expect.objectContaining({ studentEmail: '456@uteq.edu.mx' }),
      ]);
    },
  );

  it('rejects duplicate or malformed spreadsheet rows before creating a batch', async () => {
    const buffer = Buffer.from(
      'email,name\n123@uteq.edu.mx,Ana\n123@uteq.edu.mx,Luis\n',
    );
    await expect(
      service.createBatch(
        batchDto,
        {
          originalname: 'students.csv',
          size: buffer.length,
          buffer,
        } as Express.Multer.File,
        'teacher',
        UserRole.USER,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(batches.create).not.toHaveBeenCalled();
  });

  it('assigns PDFs by matrícula and rejects ambiguous matches before writing', async () => {
    const recordId = new Types.ObjectId();
    query.exec
      .mockResolvedValueOnce({ _id: batchId })
      .mockResolvedValueOnce([
        { _id: recordId, studentEmail: '123@uteq.edu.mx' },
      ]);
    await expect(
      service.uploadBatchFiles(
        batchId.toString(),
        [pdf],
        'teacher',
        UserRole.USER,
      ),
    ).resolves.toEqual({ count: 1 });
    expect(batches.findOne).toHaveBeenCalledWith({
      _id: batchId.toString(),
      createdBy: 'teacher',
    });
    expect(certifications.bulkWrite).toHaveBeenCalledWith([
      expect.objectContaining({
        updateOne: expect.objectContaining({
          filter: { _id: recordId, batch: batchId.toString() },
          update: {
            $set: {
              file: pdf.buffer,
              status: 'completed',
              validationStatus: CertificationValidation.UNDER_REVIEW,
              validatedBy: null,
              validatedAt: null,
            },
          },
        }),
      }),
    ]);
    certifications.bulkWrite.mockClear();
    query.exec.mockResolvedValueOnce({ _id: batchId }).mockResolvedValueOnce([
      { _id: recordId, studentEmail: '123@uteq.edu.mx' },
      { _id: new Types.ObjectId(), studentEmail: '123@example.com' },
    ]);
    await expect(
      service.uploadBatchFiles(
        batchId.toString(),
        [pdf],
        'teacher',
        UserRole.USER,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(certifications.bulkWrite).not.toHaveBeenCalled();
  });

  it('only allows users with validation permission to access the validation queue and files', async () => {
    await expect(
      service.findAllForValidation('teacher'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.getFileForValidation(batchId.toString(), 'teacher'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.setValidation(batchId.toString(), 'teacher', true),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(certifications.find).not.toHaveBeenCalled();
    expect(certifications.findOne).not.toHaveBeenCalled();
    expect(certifications.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('allows a permitted validator to approve and cancel approval atomically', async () => {
    users.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ canValidateElements: true }),
    });
    query.exec
      .mockResolvedValueOnce({
        _id: batchId,
        validationStatus: CertificationValidation.VALIDATED,
      })
      .mockResolvedValueOnce({
        _id: batchId,
        validationStatus: CertificationValidation.UNDER_REVIEW,
      });
    await expect(
      service.setValidation(batchId.toString(), 'validator', true),
    ).resolves.toEqual({
      _id: batchId,
      validationStatus: CertificationValidation.VALIDATED,
    });
    expect(certifications.findOneAndUpdate).toHaveBeenLastCalledWith(
      {
        _id: batchId.toString(),
        validationStatus: { $in: [CertificationValidation.UNDER_REVIEW, null] },
      },
      expect.objectContaining({
        validationStatus: CertificationValidation.VALIDATED,
        validatedBy: 'validator',
        validatedAt: expect.any(Date),
      }),
      { new: true },
    );
    await service.setValidation(batchId.toString(), 'validator', false);
    expect(certifications.findOneAndUpdate).toHaveBeenLastCalledWith(
      {
        _id: batchId.toString(),
        validationStatus: CertificationValidation.VALIDATED,
      },
      {
        validationStatus: CertificationValidation.UNDER_REVIEW,
        validatedBy: null,
        validatedAt: null,
      },
      { new: true },
    );
  });

  it('exposes all records to permitted validators and defaults legacy validation state', async () => {
    users.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ canValidateElements: true }),
    });
    query.exec.mockResolvedValueOnce([{ status: 'requested' }]);
    await expect(service.findAllForValidation('validator')).resolves.toEqual([
      expect.objectContaining({
        validationStatus: CertificationValidation.UNDER_REVIEW,
      }),
    ]);
    expect(certifications.find).toHaveBeenCalledWith({});
  });

  it('allows permitted validators to preview the file and rejects missing certificates', async () => {
    users.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ canValidateElements: true }),
    });
    query.exec
      .mockResolvedValueOnce({ file: pdf.buffer })
      .mockResolvedValueOnce(null);
    await expect(
      service.getFileForValidation(batchId.toString(), 'validator'),
    ).resolves.toEqual(pdf.buffer);
    await expect(
      service.getFileForValidation(batchId.toString(), 'validator'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('clears validation when a certification is edited and when its shared batch group changes', async () => {
    query.exec
      .mockResolvedValueOnce({ _id: new Types.ObjectId(), batch: batchId })
      .mockResolvedValueOnce({ modifiedCount: 1 });
    certifications.updateMany.mockResolvedValue({ modifiedCount: 2 });
    await service.update(
      batchId.toString(),
      { ...dto, group: 'Nuevo' },
      undefined,
      'teacher',
      UserRole.USER,
    );
    const reset = {
      validationStatus: CertificationValidation.UNDER_REVIEW,
      validatedBy: null,
      validatedAt: null,
    };
    expect(certifications.findOneAndUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining(reset),
      expect.anything(),
    );
    expect(certifications.updateMany).toHaveBeenCalledWith(
      { batch: batchId },
      reset,
    );
  });

  it('does not clear other certifications when the shared batch group is unchanged', async () => {
    query.exec
      .mockResolvedValueOnce({ _id: new Types.ObjectId(), batch: batchId })
      .mockResolvedValueOnce({ modifiedCount: 0 });
    await service.update(
      batchId.toString(),
      { ...dto, group: 'Mismo' },
      undefined,
      'teacher',
      UserRole.USER,
    );
    expect(certifications.updateMany).not.toHaveBeenCalled();
  });
});
