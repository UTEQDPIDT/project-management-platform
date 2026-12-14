import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { UserRole } from '@repo/types';
import { CertificationCatalogController } from './certification-catalog.controller';
import {
  CertificationCatalog,
  CertificationCatalogSeed,
} from './certification-catalog.schema';
import { CertificationCatalogService } from './certification-catalog.service';

describe('Certification catalogs', () => {
  const catalogs = {
    init: jest.fn().mockResolvedValue(undefined),
    insertMany: jest.fn(),
    create: jest.fn(),
    exists: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
  };
  const seeds = {
    init: jest.fn().mockResolvedValue(undefined),
    exists: jest.fn(),
    create: jest.fn(),
  };
  const session = {
    withTransaction: jest.fn(async (callback: () => Promise<void>) =>
      callback(),
    ),
    endSession: jest.fn(),
  };
  const connection = { startSession: jest.fn().mockResolvedValue(session) };
  let service: CertificationCatalogService;
  const id = '507f1f77bcf86cd799439011';

  beforeEach(async () => {
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        CertificationCatalogService,
        {
          provide: getModelToken(CertificationCatalog.name),
          useValue: catalogs,
        },
        {
          provide: getModelToken(CertificationCatalogSeed.name),
          useValue: seeds,
        },
        { provide: getConnectionToken(), useValue: connection },
      ],
    }).compile();
    service = module.get(CertificationCatalogService);
  });

  it('initializes defaults once and does not restore deleted defaults on subsequent starts', async () => {
    seeds.exists
      .mockReturnValueOnce({ session: jest.fn().mockResolvedValue(null) })
      .mockReturnValueOnce({
        session: jest
          .fn()
          .mockResolvedValue({ _id: 'initial-certification-catalogs' }),
      });
    await service.onModuleInit();
    await service.onModuleInit();
    expect(catalogs.insertMany).toHaveBeenCalledTimes(1);
    expect(catalogs.insertMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        { kind: 'academies', name: 'Siemens' },
        { kind: 'issuers', name: 'PLM del Norte' },
        { kind: 'software', name: 'Solid Edge' },
      ]),
      { session },
    );
    expect(seeds.create).toHaveBeenCalledTimes(1);
    expect(session.endSession).toHaveBeenCalledTimes(2);
  });

  it('only tolerates a concurrent seed conflict after another initializer commits', async () => {
    session.withTransaction.mockRejectedValueOnce({ code: 11000 });
    seeds.exists.mockResolvedValueOnce({
      _id: 'initial-certification-catalogs',
    });
    await expect(service.onModuleInit()).resolves.toBeUndefined();
    session.withTransaction.mockRejectedValueOnce({ code: 11000 });
    seeds.exists.mockResolvedValueOnce(null);
    await expect(service.onModuleInit()).rejects.toEqual({ code: 11000 });
  });

  it('validates catalog selections and rejects missing entries', async () => {
    catalogs.exists
      .mockResolvedValueOnce({ _id: id })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ _id: id });
    await expect(
      service.validateSelections('Siemens', 'Retired', 'Solid Edge'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(catalogs.exists).toHaveBeenCalledWith({
      kind: 'issuers',
      name: 'Retired',
    });
  });

  it('enforces catalog kind, names, duplicates and item scope', async () => {
    await expect(service.create('unknown', 'Name')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.create('academies', '  ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    catalogs.create.mockRejectedValueOnce({ code: 11000 });
    await expect(service.create('academies', 'Siemens')).rejects.toBeInstanceOf(
      ConflictException,
    );
    catalogs.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.update('issuers', id, 'New')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(catalogs.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id, kind: 'issuers' },
      { name: 'New' },
      { new: true, runValidators: true },
    );
    catalogs.findOneAndDelete.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.remove('software', id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(catalogs.findOneAndDelete).toHaveBeenCalledWith({
      _id: id,
      kind: 'software',
    });
  });

  it('only allows administrators to modify catalog entries', () => {
    const controller = new CertificationCatalogController(service);
    const user = { user: { role: UserRole.USER } };
    expect(() => controller.create('academies', 'New', user)).toThrow(
      ForbiddenException,
    );
    expect(() => controller.update('academies', id, 'New', user)).toThrow(
      ForbiddenException,
    );
    expect(() => controller.remove('academies', id, user)).toThrow(
      ForbiddenException,
    );
  });
});
