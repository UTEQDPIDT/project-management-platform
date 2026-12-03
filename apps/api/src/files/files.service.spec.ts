import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EntityType, FilePurpose, UserRole } from '@repo/types';
import mongoose from 'mongoose';
import { FilesService } from './files.service';

describe('FilesService', () => {
  let service: FilesService;

  const fileModelMock = {
    findById: jest.fn(),
    findByIdAndDelete: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
  };

  const projectModelMock = {
    findById: jest.fn(),
  };

  const eventModelMock = {
    findById: jest.fn().mockResolvedValue({ validationStatus: undefined }),
    find: jest.fn(),
  };

  const activityModelMock = {
    findById: jest.fn(),
    find: jest.fn(),
  };

  const productModelMock = {
    findById: jest.fn(),
    find: jest.fn(),
  };

  const bucketMock = {
    delete: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    eventModelMock.findById.mockResolvedValue({ validationStatus: undefined });

    service = Object.create(FilesService.prototype) as FilesService;
    (service as unknown as { fileModel: typeof fileModelMock }).fileModel = fileModelMock;
    (service as unknown as { projectModel: typeof projectModelMock }).projectModel = projectModelMock;
    (service as unknown as { eventModel: typeof eventModelMock }).eventModel = eventModelMock;
    (service as unknown as { activityModel: typeof activityModelMock }).activityModel = activityModelMock;
    (service as unknown as { productModel: typeof productModelMock }).productModel = productModelMock;
    (service as unknown as { bucket: typeof bucketMock }).bucket = bucketMock;
  });

  describe('duplicate filenames', () => {
    beforeEach(() => {
      activityModelMock.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ _id: 'activity-1' }]) });
      productModelMock.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ _id: 'product-1' }]) });
      eventModelMock.find.mockReturnValue({ select: jest.fn().mockResolvedValue([]) });
      fileModelMock.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    });

    it('checks project files, activity evidence and product files regardless of purpose', async () => {
      fileModelMock.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ originalName: 'report.pdf' }) });

      await expect(service.ensureUniqueFileNames(['report.pdf'], 'project-1', EntityType.PROJECT))
        .rejects.toThrow('Ya existe un archivo con el nombre "report.pdf"');
      expect(fileModelMock.findOne).toHaveBeenCalledWith({
        originalName: { $in: ['report.pdf'] },
        $or: [
          { entityType: EntityType.PROJECT, entityId: 'project-1' },
          { entityType: EntityType.ACTIVITY, entityId: { $in: ['activity-1'] } },
          { entityType: EntityType.PRODUCT, entityId: { $in: ['product-1'] } },
        ],
      });
    });

    it('includes linked products and event activity evidence for event uploads', async () => {
      eventModelMock.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ products: ['linked-product'] }]) });
      await service.ensureUniqueFileNames(['evidence.pdf'], 'event-1', EntityType.EVENT);
      expect(activityModelMock.find).toHaveBeenCalledWith({
        $or: [{ entityType: EntityType.EVENT, entityId: 'event-1' }],
      });
      expect(fileModelMock.findOne).toHaveBeenCalledWith({
        originalName: { $in: ['evidence.pdf'] },
        $or: [
          { entityType: EntityType.EVENT, entityId: 'event-1' },
          { entityType: EntityType.ACTIVITY, entityId: { $in: ['activity-1'] } },
          { entityType: EntityType.PRODUCT, entityId: { $in: ['linked-product'] } },
        ],
      });
    });

    it('checks the parent event when uploading activity evidence', async () => {
      activityModelMock.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue({ entityId: 'event-1', entityType: EntityType.EVENT }),
      });
      eventModelMock.find.mockReturnValue({ select: jest.fn().mockResolvedValue([{ products: [] }]) });
      await service.ensureUniqueFileNames(['evidence.pdf'], 'activity-1', EntityType.ACTIVITY);
      expect(activityModelMock.find).toHaveBeenCalledWith({
        $or: [{ entityType: EntityType.EVENT, entityId: 'event-1' }],
      });
    });

    it('checks a product against its project and events it belongs to', async () => {
      productModelMock.findById.mockReturnValue({
        select: jest.fn().mockResolvedValue({ projectId: 'project-1' }),
      });
      eventModelMock.find
        .mockReturnValueOnce({ select: jest.fn().mockResolvedValue([{ _id: 'event-1' }]) })
        .mockReturnValueOnce({ select: jest.fn().mockResolvedValue([{ products: ['other-product'] }]) });
      await service.ensureUniqueFileNames(['product.pdf'], 'product-1', EntityType.PRODUCT);
      expect(fileModelMock.findOne).toHaveBeenCalledWith({
        originalName: { $in: ['product.pdf'] },
        $or: [
          { entityType: EntityType.PROJECT, entityId: 'project-1' },
          { entityType: EntityType.EVENT, entityId: 'event-1' },
          { entityType: EntityType.ACTIVITY, entityId: { $in: ['activity-1'] } },
          { entityType: EntityType.PRODUCT, entityId: { $in: ['product-1', 'other-product'] } },
        ],
      });
    });

    it('allows the same name when it exists only in another project', async () => {
      fileModelMock.findOne.mockImplementation((query) => ({
        select: jest.fn().mockResolvedValue(
          query.$or.some((scope: { entityId: unknown }) => scope.entityId === 'other-project')
            ? { originalName: 'report.pdf' }
            : null,
        ),
      }));
      await expect(service.ensureUniqueFileNames(['report.pdf'], 'project-1', EntityType.PROJECT))
        .resolves.toBeUndefined();
    });

    it('rejects duplicate names in a batch before writing any file', async () => {
      const file = { originalname: 'same.pdf' } as Express.Multer.File;
      const upload = jest.spyOn(service, 'uploadToGridFS');
      await expect(service.uploadFiles([file, file], 'event-1', EntityType.EVENT, FilePurpose.GENERIC, 'user'))
        .rejects.toBeInstanceOf(ConflictException);
      expect(upload).not.toHaveBeenCalled();
      expect(fileModelMock.create).not.toHaveBeenCalled();
    });

    it('rejects an existing filename before writing to GridFS', async () => {
      fileModelMock.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ originalName: 'same.pdf' }) });
      const upload = jest.spyOn(service, 'uploadToGridFS');
      await expect(service.uploadFile(
        { originalname: 'same.pdf' } as Express.Multer.File,
        'event-1', EntityType.EVENT, FilePurpose.GENERIC, 'user',
      )).rejects.toBeInstanceOf(ConflictException);
      expect(upload).not.toHaveBeenCalled();
    });

    it('checks the entire batch for existing names before writing any file', async () => {
      fileModelMock.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue({ originalName: 'existing.pdf' }) });
      const upload = jest.spyOn(service, 'uploadToGridFS');
      const files = ['new.pdf', 'existing.pdf'].map((originalname) => ({ originalname }) as Express.Multer.File);
      await expect(service.uploadFiles(files, 'event-1', EntityType.EVENT, FilePurpose.GENERIC, 'user'))
        .rejects.toBeInstanceOf(ConflictException);
      expect(fileModelMock.findOne).toHaveBeenCalledWith(expect.objectContaining({
        originalName: { $in: ['new.pdf', 'existing.pdf'] },
      }));
      expect(upload).not.toHaveBeenCalled();
    });
  });

  it('should delete file when actor owns the file', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: { toString: () => 'u1' },
      entityId: { toString: () => 'e1' },
      entityType: EntityType.EVENT,
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });
    fileModelMock.findByIdAndDelete.mockResolvedValue({ _id: 'f1' });

    const result = await service.deleteFile('f1', 'u1', UserRole.USER);

    expect(result).toEqual({ _id: 'f1' });
    expect(fileModelMock.findByIdAndDelete).toHaveBeenCalledWith('f1');
    expect(bucketMock.delete).toHaveBeenCalledTimes(1);
  });

  it('denies an excluded file owner access to a project file', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: 'member',
      entityId: 'project-1',
      entityType: EntityType.PROJECT,
    });
    projectModelMock.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        populate: jest.fn().mockResolvedValue({
          owner: 'project-owner',
          team: { memberships: [{ _id: 'm1', user: 'member', status: 'ACTIVE' }] },
          excludedTeamMemberships: ['m1'],
        }),
      }),
    });

    await expect(service.getFileMetadataForActor('f1', 'member', UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.deleteFile('f1', 'member', UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(fileModelMock.findByIdAndDelete).not.toHaveBeenCalled();
  });

  it('allows an individual participant to read a project file', async () => {
    const file = { _id: 'f1', owner: 'other', entityId: 'project-1', entityType: EntityType.PROJECT };
    fileModelMock.findById.mockResolvedValue(file);
    projectModelMock.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        populate: jest.fn().mockResolvedValue({ owner: 'owner', individualParticipants: ['member'] }),
      }),
    });
    await expect(service.getFileMetadataForActor('f1', 'member', UserRole.USER)).resolves.toEqual(file);
  });

  it('should allow admin to delete any file', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: { toString: () => 'owner-1' },
      entityId: { toString: () => 'e1' },
      entityType: EntityType.EVENT,
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });
    fileModelMock.findByIdAndDelete.mockResolvedValue({ _id: 'f1' });

    await service.deleteFile('f1', 'admin-user', UserRole.ADMIN);

    expect(fileModelMock.findByIdAndDelete).toHaveBeenCalledWith('f1');
  });

  it('should reject file deletion when actor is not owner and not admin', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: { toString: () => 'u1' },
      entityId: { toString: () => 'e1' },
      entityType: EntityType.EVENT,
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });

    await expect(
      service.deleteFile('f1', 'u2', UserRole.USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(fileModelMock.findByIdAndDelete).not.toHaveBeenCalled();
  });

  it('should allow active team member to delete a project-backed file', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: { toString: () => 'u1' },
      entityId: { toString: () => 'activity-1' },
      entityType: EntityType.ACTIVITY,
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });
    activityModelMock.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        entityType: EntityType.PROJECT,
        entityId: { toString: () => 'project-1' },
      }),
    });
    projectModelMock.findById
      .mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue({
            owner: { toString: () => 'owner-1' },
            team: {
              memberships: [
                { user: { toString: () => 'team-user' }, status: 'ACTIVE' },
              ],
            },
          }),
        }),
      })
      .mockReturnValueOnce({
        select: jest.fn().mockResolvedValue({
          status: 'PENDING',
          validationStatus: null,
        }),
      });
    fileModelMock.findByIdAndDelete.mockResolvedValue({ _id: 'f1' });

    await service.deleteFile('f1', 'team-user', UserRole.USER);

    expect(fileModelMock.findByIdAndDelete).toHaveBeenCalledWith('f1');
  });

  it('should allow assigned user when activity entityId is populated object', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: { toString: () => 'u1' },
      entityId: { toString: () => 'activity-1' },
      entityType: EntityType.ACTIVITY,
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });

    activityModelMock.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        entityType: EntityType.PROJECT,
        entityId: { _id: { toHexString: () => '507f1f77bcf86cd799439012' } },
      }),
    });

    projectModelMock.findById
      .mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue({
            owner: { toString: () => 'owner-1' },
            team: {
              memberships: [
                { user: { _id: 'team-user' }, status: 'ACTIVE' },
              ],
            },
          }),
        }),
      })
      .mockReturnValueOnce({
        select: jest.fn().mockResolvedValue({
          status: 'PENDING',
          validationStatus: null,
        }),
      });

    fileModelMock.findByIdAndDelete.mockResolvedValue({ _id: 'f1' });

    await service.deleteFile('f1', 'team-user', UserRole.USER);

    expect(fileModelMock.findByIdAndDelete).toHaveBeenCalledWith('f1');
  });

  it('should allow assigned user for legacy plural entity types', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: { toString: () => 'u1' },
      entityId: { toString: () => 'activity-legacy' },
      entityType: 'activities',
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });

    activityModelMock.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        entityType: 'projects',
        entityId: { toString: () => 'project-legacy' },
      }),
    });

    projectModelMock.findById
      .mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue({
            owner: { toString: () => 'owner-1' },
            team: {
              memberships: [{ user: { _id: 'team-user' }, status: 'ACTIVE' }],
            },
          }),
        }),
      })
      .mockReturnValueOnce({
        select: jest.fn().mockResolvedValue({
          status: 'PENDING',
          validationStatus: null,
        }),
      });

    fileModelMock.findByIdAndDelete.mockResolvedValue({ _id: 'f1' });

    await service.deleteFile('f1', 'team-user', UserRole.USER);

    expect(fileModelMock.findByIdAndDelete).toHaveBeenCalledWith('f1');
  });

  it('should allow assigned user when file entityType is legacy unknown but entityId is activity', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: { toString: () => 'u1' },
      entityId: { toString: () => 'activity-legacy-unknown' },
      entityType: 'activity_evidence_legacy',
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });

    activityModelMock.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        entityType: EntityType.PROJECT,
        entityId: { toString: () => 'project-legacy-unknown' },
      }),
    });

    projectModelMock.findById
      .mockReturnValueOnce({
        select: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue({
            owner: { toString: () => 'owner-1' },
            team: {
              memberships: [{ user: { _id: 'team-user' }, status: 'ACTIVE' }],
            },
          }),
        }),
      })
      .mockReturnValueOnce({
        select: jest.fn().mockResolvedValue({
          status: 'PENDING',
          validationStatus: null,
        }),
      });

    fileModelMock.findByIdAndDelete.mockResolvedValue({ _id: 'f1' });

    await service.deleteFile('f1', 'team-user', UserRole.USER);

    expect(fileModelMock.findByIdAndDelete).toHaveBeenCalledWith('f1');
  });

  it('should reject file deletion when owner metadata is missing', async () => {
    fileModelMock.findById.mockResolvedValue({
      _id: 'f1',
      owner: null,
      entityId: { toString: () => 'e1' },
      entityType: EntityType.EVENT,
      gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
    });

    await expect(
      service.deleteFile('f1', 'u1', UserRole.USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('should throw NotFoundException when file does not exist', async () => {
    fileModelMock.findById.mockResolvedValue(null);

    await expect(
      service.deleteFile('missing', 'u1', UserRole.USER),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('should delete all owner files and return deleted count', async () => {
    const files = [
      {
        _id: { toString: () => 'f1' },
        owner: { toString: () => 'u1' },
        entityId: { toString: () => 'e1' },
        entityType: EntityType.EVENT,
        gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439011'),
      },
      {
        _id: { toString: () => 'f2' },
        owner: { toString: () => 'u1' },
        entityId: { toString: () => 'e2' },
        entityType: EntityType.EVENT,
        gridFsId: new mongoose.Types.ObjectId('507f1f77bcf86cd799439012'),
      },
    ];

    fileModelMock.find.mockResolvedValue(files);
    fileModelMock.findById.mockImplementation(async (id: string) => {
      if (id === 'f1') return files[0];
      if (id === 'f2') return files[1];
      return null;
    });
    fileModelMock.findByIdAndDelete.mockResolvedValue({ _id: 'deleted' });

    const result = await service.deleteFilesByOwner('u1', 'u1', UserRole.USER);

    expect(result).toEqual({
      message: 'Files deleted successfully',
      deletedCount: 2,
    });
    expect(fileModelMock.find).toHaveBeenCalledWith({ owner: 'u1' });
    expect(fileModelMock.findByIdAndDelete).toHaveBeenCalledTimes(2);
  });

  it('should reject owner bulk deletion for unauthorized actor', async () => {
    await expect(
      service.deleteFilesByOwner('u1', 'u2', UserRole.USER),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
