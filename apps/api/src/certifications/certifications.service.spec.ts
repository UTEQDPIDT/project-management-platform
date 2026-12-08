import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { UserRole } from '@repo/types';
import { FileValidationPipe } from '../common/pipes';
import { Certification } from './certification.schema';
import { CertificationsService } from './certifications.service';
import { CreateCertificationDto } from './create-certification.dto';
import { CertificationCatalogService } from './certification-catalog.service';

describe('CertificationsService', () => {
  const query = {
    populate: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };
  const model = {
    create: jest.fn(),
    find: jest.fn().mockReturnValue(query),
    findOne: jest.fn().mockReturnValue(query),
  };
  const catalogs = {
    validateSelections: jest.fn().mockResolvedValue(undefined),
  };
  let service: CertificationsService;
  const dto: CreateCertificationDto = {
    academy: 'Siemens',
    issuer: 'PLM del Norte',
    software: 'Solid Edge',
    level: '1',
    issueDate: '2024-02-29',
  };
  const file = {
    buffer: Buffer.from('%PDF-1.4'),
    mimetype: 'application/pdf',
    size: 8,
    originalname: 'certificado.pdf',
  } as Express.Multer.File;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        CertificationsService,
        { provide: getModelToken(Certification.name), useValue: model },
        { provide: CertificationCatalogService, useValue: catalogs },
      ],
    }).compile();
    service = module.get(CertificationsService);
  });

  it('stores the authenticated owner and the manually entered date without returning the PDF', async () => {
    model.create.mockResolvedValue({ _id: 'cert-id', file: file.buffer });
    await expect(service.create(dto, file, 'owner-id')).resolves.toEqual({
      _id: 'cert-id',
    });
    expect(model.create).toHaveBeenCalledWith({
      ...dto,
      user: 'owner-id',
      issueDate: new Date('2024-02-29T00:00:00.000Z'),
      file: file.buffer,
    });
  });

  it('rejects a PDF MIME type with non-PDF content', async () => {
    await expect(
      service.create(
        dto,
        { ...file, buffer: Buffer.from('not pdf') },
        'owner-id',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(model.create).not.toHaveBeenCalled();
  });

  it('accepts today in Mexico City and rejects tomorrow, including around UTC midnight', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-08T03:00:00Z'));
    try {
      model.create.mockResolvedValue({ _id: 'cert-id' });
      await expect(
        service.create({ ...dto, issueDate: '2026-12-07' }, file, 'owner'),
      ).resolves.toEqual({ _id: 'cert-id' });
      model.create.mockClear();
      await expect(
        service.create({ ...dto, issueDate: '2026-12-08' }, file, 'owner'),
      ).rejects.toThrow('La fecha de emisión no puede ser futura.');
      expect(model.create).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects values removed from the current catalogs', async () => {
    catalogs.validateSelections.mockRejectedValueOnce(
      new BadRequestException('Catálogo inválido'),
    );
    await expect(service.create(dto, file, 'owner')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(model.create).not.toHaveBeenCalled();
  });

  it('filters regular users and lets administrators list all records', async () => {
    query.exec.mockResolvedValue([]);
    await service.findAll('owner-id', UserRole.USER);
    expect(model.find).toHaveBeenLastCalledWith({ user: 'owner-id' });
    await service.findAll('admin-id', UserRole.ADMIN);
    expect(model.find).toHaveBeenLastCalledWith({});
    expect(query.populate).toHaveBeenCalledWith(
      'user',
      'givenName familyName type',
    );
  });

  it('only finds files belonging to the caller, but allows admins to retrieve any', async () => {
    const id = '507f1f77bcf86cd799439011';
    query.exec
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ file: file.buffer });
    await expect(
      service.getFile(id, 'other-user', UserRole.USER),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(model.findOne).toHaveBeenLastCalledWith({
      _id: id,
      user: 'other-user',
    });
    await expect(service.getFile(id, 'admin', UserRole.ADMIN)).resolves.toEqual(
      file.buffer,
    );
    expect(model.findOne).toHaveBeenLastCalledWith({ _id: id });
  });

  it('rejects invalid file IDs without querying the database', async () => {
    await expect(
      service.getFile('bad-id', 'owner', UserRole.USER),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(model.findOne).not.toHaveBeenCalled();
  });

  it('validates catalog values, calendar dates, and unexpected owner fields', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const metadata = {
      type: 'body' as const,
      metatype: CreateCertificationDto,
    };
    await expect(pipe.transform(dto, metadata)).resolves.toBeInstanceOf(
      CreateCertificationDto,
    );
    await expect(
      pipe.transform({ ...dto, issueDate: '2023-02-29' }, metadata),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ ...dto, academy: '' }, metadata),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ ...dto, user: 'other' }, metadata),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requires a PDF within the size limit', () => {
    const pipe = new FileValidationPipe(5 * 1024 * 1024, ['application/pdf']);
    expect(() => pipe.transform(undefined)).toThrow(BadRequestException);
    expect(() =>
      pipe.transform({ ...file, size: 5 * 1024 * 1024 + 1 }),
    ).toThrow(BadRequestException);
    expect(() => pipe.transform({ ...file, mimetype: 'text/plain' })).toThrow(
      BadRequestException,
    );
    expect(pipe.transform(file)).toEqual(file);
  });
});
