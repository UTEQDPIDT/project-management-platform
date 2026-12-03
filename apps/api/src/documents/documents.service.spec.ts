import { BadRequestException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { ProjectStatus, ProjectValidation, Status, TeamsGrade, UserType } from '@repo/types';
import { Types } from 'mongoose';
import { Writable } from 'node:stream';
import { Activity } from '../schemas/activities.schema';
import { Project } from '../schemas/project.schema';
import { User } from '../schemas/user.schema';
import { Recognition } from './document.schema';
import { DocumentsService } from './documents.service';
import { renderRecognition } from './recognition-pdf';
import { renderRecognitionDocx } from './recognition-docx';

jest.mock('./recognition-pdf', () => ({ renderRecognition: jest.fn() }));
jest.mock('./recognition-docx', () => ({ renderRecognitionDocx: jest.fn() }));

describe('DocumentsService eligibility', () => {
  const userId = '507f1f77bcf86cd799439011';
  const projectId = '507f1f77bcf86cd799439012';
  const membershipId = '507f1f77bcf86cd799439013';
  const users = { findOne: jest.fn(), find: jest.fn() };
  const projects = { find: jest.fn(), findById: jest.fn() };
  const activities = { find: jest.fn() };
  const recognitions = { find: jest.fn(), findById: jest.fn(), findOneAndUpdate: jest.fn(), create: jest.fn() };
  let service: DocumentsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    users.findOne.mockResolvedValue({ _id: userId, type: UserType.MAESTRO });
    users.find.mockReturnValue({ select: () => Promise.resolve([]) });
    const module = await Test.createTestingModule({
      providers: [
        DocumentsService,
        { provide: getConnectionToken(), useValue: { db: { collection: () => ({}) } } },
        { provide: getModelToken(Recognition.name), useValue: recognitions },
        { provide: getModelToken(User.name), useValue: users },
        { provide: getModelToken(Project.name), useValue: projects },
        { provide: getModelToken(Activity.name), useValue: activities },
      ],
    }).compile();
    service = module.get(DocumentsService);
  });

  it('lists current team status for each recognition, including deleted projects', async () => {
    const withTeam = new Types.ObjectId();
    const withoutTeam = new Types.ObjectId();
    const deleted = new Types.ObjectId();
    const records = [
      { projectId: withTeam, projectName: 'Con equipo' },
      { projectId: withoutTeam, projectName: 'Sin equipo' },
      { projectId: deleted, projectName: 'Proyecto eliminado' },
      { projectId: withTeam, projectName: 'Otra constancia' },
    ];
    recognitions.find.mockReturnValue({
      select: () => ({ sort: () => ({ lean: () => Promise.resolve(records) }) }),
    });
    projects.find.mockReturnValue({
      select: () => ({ lean: () => Promise.resolve([
        { _id: withTeam, team: new Types.ObjectId() },
        { _id: withoutTeam, team: null },
      ]) }),
    });

    await expect(service.list()).resolves.toEqual([
      { ...records[0], hasTeam: true },
      { ...records[1], hasTeam: false },
      { ...records[2], hasTeam: null },
      { ...records[3], hasTeam: true },
    ]);
    expect(projects.find).toHaveBeenCalledWith({
      _id: { $in: [withTeam.toString(), withoutTeam.toString(), deleted.toString()] },
    });
  });

  it('lists owned or active selected team projects, excluding other memberships', async () => {
    const fixtures = [
      { _id: projectId, name: 'Owner', owner: userId },
      { _id: 'p2', name: 'Member', team: { memberships: [{ _id: membershipId, user: userId, status: 'ACTIVE' }] } },
      { _id: 'p3', name: 'Excluded', team: { memberships: [{ _id: membershipId, user: userId, status: 'ACTIVE' }] }, excludedTeamMemberships: [membershipId] },
      { _id: 'p4', name: 'Pending', team: { memberships: [{ _id: membershipId, user: userId, status: 'PENDING' }] } },
    ];
    projects.find.mockReturnValue({
      select: () => ({ populate: () => Promise.resolve(fixtures) }),
    });

    await expect(service.eligibleProjects(userId)).resolves.toEqual([
      { _id: projectId, name: 'Owner' }, { _id: 'p2', name: 'Member' },
    ]);
    expect(projects.find).toHaveBeenCalledWith({
      validationStatus: { $ne: ProjectValidation.UNDER_REVIEW },
    });
  });

  it.each([
    { validationStatus: ProjectValidation.UNDER_REVIEW, owner: userId },
    { validationStatus: ProjectValidation.FIRST_VALIDATION, owner: 'another-user' },
    { validationStatus: ProjectValidation.FIRST_VALIDATION, team: { memberships: [{ _id: membershipId, user: userId, status: 'ACTIVE' }] }, excludedTeamMemberships: [membershipId] },
  ])('refuses issuance for ineligible projects', async (project) => {
    projects.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue(project),
        }),
      }),
    });
    await expect(service.create({ userId, projectId, folio: '123' })).rejects.toBeInstanceOf(BadRequestException);
    expect(activities.find).not.toHaveBeenCalled();
  });

  it('lists individual participants and identifies a developer in a teamless recognition', async () => {
      const ownerId = new Types.ObjectId();
      const participantId = new Types.ObjectId(userId);
      users.findOne.mockResolvedValue({ _id: participantId, givenName: 'Ana', familyName: 'López' });
      users.find.mockReturnValue({ select: () => Promise.resolve([
        { _id: ownerId, givenName: 'Luis', familyName: 'Pérez', type: UserType.MAESTRO },
        { _id: participantId, givenName: 'Ana', familyName: 'López', type: UserType.MAESTRO },
      ]) });
      projects.findById.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockReturnValue({ populate: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(projectId), owner: ownerId, individualParticipants: [participantId],
            validationStatus: ProjectValidation.FIRST_VALIDATION,
            name: 'Proyecto', objective: 'Objetivo', status: ProjectStatus.IN_PROGRESS,
          }) }),
        }),
      });
      activities.find.mockReturnValue({ lean: () => Promise.resolve([]) });
      recognitions.findById.mockResolvedValue({
        userId: participantId, projectId: new Types.ObjectId(projectId),
        issuedAt: new Date(), folio: '123', year: 2025, fileId: new Types.ObjectId(),
      });
      recognitions.findOneAndUpdate.mockResolvedValue({});
      jest.mocked(renderRecognition).mockResolvedValue(Buffer.from('%PDF'));
      const stream = Object.assign(new Writable({ write(_chunk, _encoding, callback) { callback(); } }), { id: new Types.ObjectId() });
      Object.defineProperty(service, 'bucket', { value: {
        openUploadStream: jest.fn().mockReturnValue(stream), delete: jest.fn().mockResolvedValue(undefined),
      } });

      await service.refresh('507f1f77bcf86cd799439014');
      expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({
        userTeamMembership: 'Miembro Desarrollador de Proyecto',
        activeTeamMembers: [
          { name: 'Luis Pérez', type: 'maestro' },
          { name: 'Ana López', type: 'maestro' },
        ],
      }));
  });

  it('refreshes current project data without changing the user, project, folio or issuance date', async () => {
    const id = '507f1f77bcf86cd799439014';
    const oldFileId = new Types.ObjectId();
    const newFileId = new Types.ObjectId();
    const issuedAt = new Date('2025-03-10T18:00:00Z');
    const existing = {
      userId: new Types.ObjectId(userId), projectId: new Types.ObjectId(projectId),
      fileId: oldFileId, folio: '123', year: 2025, issuedAt,
    };
    const user = { _id: new Types.ObjectId(userId), givenName: 'María', familyName: 'Pérez', email: 'maria@example.test' };
    const project = {
      _id: new Types.ObjectId(projectId), owner: user._id,
      validationStatus: ProjectValidation.FIRST_VALIDATION,
      name: 'Proyecto actualizado', objective: 'Objetivo actualizado', status: ProjectStatus.IN_PROGRESS,
    };
    users.findOne.mockResolvedValue(user);
    projects.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue(project),
        }),
      }),
    });
    activities.find.mockReturnValue({ lean: () => Promise.resolve([
      { name: 'Terminada', status: Status.COMPLETED },
      { name: 'Pendiente', status: Status.PENDING },
    ]) });
    recognitions.findById.mockResolvedValue(existing);
    recognitions.findOneAndUpdate.mockResolvedValue({ ...existing, fileId: newFileId });
    jest.mocked(renderRecognition).mockResolvedValue(Buffer.from('%PDF'));
    const stream = Object.assign(new Writable({ write(_chunk, _encoding, callback) { callback(); } }), { id: newFileId });
    const bucket = { openUploadStream: jest.fn().mockReturnValue(stream), delete: jest.fn().mockResolvedValue(undefined) };
    Object.defineProperty(service, 'bucket', { value: bucket });

    await service.refresh(id);

    expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({
      userName: 'María Pérez', projectName: 'Proyecto actualizado',
      objective: 'Objetivo actualizado', progress: 50, folio: '123', year: 2025, issuedAt,
      activities: [
        { name: 'Terminada', status: Status.COMPLETED, dueDate: undefined },
        { name: 'Pendiente', status: Status.PENDING, dueDate: undefined },
      ],
    }));
    expect(recognitions.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id, fileId: oldFileId },
      expect.objectContaining({ userId: user._id, projectId: project._id, fileId: newFileId }),
      { new: true },
    );
    const changes = recognitions.findOneAndUpdate.mock.calls[0][1];
    expect(changes).not.toHaveProperty('folio');
    expect(changes).not.toHaveProperty('issuedAt');
    expect(bucket.delete).toHaveBeenCalledWith(oldFileId);
  });

  it('does not replace a constancia when the project is no longer eligible', async () => {
    const id = '507f1f77bcf86cd799439014';
    recognitions.findById.mockResolvedValue({
      userId: new Types.ObjectId(userId), projectId: new Types.ObjectId(projectId),
      issuedAt: new Date(), folio: '123', year: 2025,
    });
    projects.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockResolvedValue({
            validationStatus: ProjectValidation.UNDER_REVIEW, owner: userId,
          }),
        }),
      }),
    });

    await expect(service.refresh(id)).rejects.toBeInstanceOf(BadRequestException);
    expect(recognitions.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('includes only selected active team participants in the recognition', async () => {
    const id = '507f1f77bcf86cd799439014';
    const selectedId = new Types.ObjectId();
    const excludedId = new Types.ObjectId();
    const pendingId = new Types.ObjectId();
    const ownerMembershipId = new Types.ObjectId();
    const selectedMembershipId = new Types.ObjectId();
    const excludedMembershipId = new Types.ObjectId();
    const team = {
      teamName: 'Equipo',
      memberships: [
        { _id: ownerMembershipId, user: new Types.ObjectId(userId), status: 'ACTIVE', role: 'OWNER' },
        { _id: selectedMembershipId, user: selectedId, status: 'active', role: 'MEMBER' },
        { _id: excludedMembershipId, user: excludedId, status: 'ACTIVE', role: 'MEMBER' },
        { _id: new Types.ObjectId(), user: pendingId, status: 'PENDING', role: 'MEMBER' },
      ],
    };
    const project = {
      _id: new Types.ObjectId(projectId), owner: new Types.ObjectId(userId), team,
      excludedTeamMemberships: [ownerMembershipId, excludedMembershipId],
      validationStatus: ProjectValidation.FIRST_VALIDATION,
      name: 'Proyecto', objective: 'Objetivo', status: ProjectStatus.IN_PROGRESS,
    };
    users.findOne.mockResolvedValue({ _id: new Types.ObjectId(userId), givenName: 'Ana', familyName: 'López' });
    users.find.mockReturnValue({ select: () => Promise.resolve([
      { _id: new Types.ObjectId(userId), givenName: 'Ana', familyName: 'López', type: UserType.MAESTRO },
      { _id: selectedId, givenName: 'Luis', familyName: 'Pérez', type: UserType.ESTUDIANTE },
    ]) });
    projects.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({ populate: jest.fn().mockResolvedValue(project) }),
      }),
    });
    activities.find.mockReturnValue({ lean: () => Promise.resolve([]) });
    recognitions.findById.mockResolvedValue({
      userId: new Types.ObjectId(userId), projectId: new Types.ObjectId(projectId),
      issuedAt: new Date(), folio: '123', year: 2025, fileId: new Types.ObjectId(),
    });
    recognitions.findOneAndUpdate.mockResolvedValue({});
    jest.mocked(renderRecognition).mockResolvedValue(Buffer.from('%PDF'));
    const stream = Object.assign(new Writable({ write(_chunk, _encoding, callback) { callback(); } }), { id: new Types.ObjectId() });
    Object.defineProperty(service, 'bucket', { value: {
      openUploadStream: jest.fn().mockReturnValue(stream), delete: jest.fn().mockResolvedValue(undefined),
    } });

    await service.refresh(id);

    expect(users.find).toHaveBeenCalledWith({ _id: { $in: [new Types.ObjectId(userId), selectedId] } });
    expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({
      activeTeamMembers: [
        { name: 'Ana López', type: 'maestro' },
        { name: 'Luis Pérez', type: 'estudiante' },
      ],
    }));
  });

  it.each([
    { grade: TeamsGrade.GRUPO_DE_INVESTIGACION, teamLeader: 'owner', projectLeader: 'owner', recipient: 'owner', useTeamRoles: false, expected: 'Líder de Proyecto', hours: 6 },
    { grade: TeamsGrade.GRUPO_DE_INVESTIGACION, teamLeader: 'owner', projectLeader: 'owner', recipient: 'owner', useTeamRoles: true, expected: 'Líder de Grupo de Investigación', hours: 6 },
    { grade: TeamsGrade.GRUPO_DE_INVESTIGACION, teamLeader: 'member', projectLeader: 'owner', recipient: 'member', useTeamRoles: false, expected: 'Miembro Desarrollador de Proyecto', hours: 3 },
    { grade: TeamsGrade.GRUPO_DE_INVESTIGACION, teamLeader: 'owner', projectLeader: 'owner', recipient: 'member', useTeamRoles: false, expected: 'Miembro Desarrollador de Proyecto', hours: 3 },
    { grade: TeamsGrade.GRUPO_DE_INVESTIGACION, teamLeader: 'owner', projectLeader: 'member', recipient: 'member', useTeamRoles: false, expected: 'Líder de Proyecto', hours: 6 },
    { grade: TeamsGrade.GRUPO_DE_INVESTIGACION, teamLeader: 'member', projectLeader: 'owner', recipient: 'member', useTeamRoles: true, expected: 'Líder de Grupo de Investigación', hours: 6 },
    { grade: TeamsGrade.GRUPO_DE_INVESTIGACION, teamLeader: 'owner', projectLeader: 'member', recipient: 'member', useTeamRoles: true, expected: 'Miembro de Grupo de Investigación', hours: 3 },
    { grade: TeamsGrade.EQUIPO_DE_ESTUDIANTES, teamLeader: 'owner', projectLeader: 'owner', recipient: 'owner', useTeamRoles: true, expected: 'Asesor de Proyecto', hours: 3 },
    { grade: TeamsGrade.EQUIPO_DE_ESTUDIANTES, teamLeader: 'owner', projectLeader: 'owner', recipient: 'member', useTeamRoles: true, expected: 'Asesor de Proyecto', hours: 3 },
    { grade: TeamsGrade.EQUIPO_DE_ESTUDIANTES, teamLeader: 'owner', projectLeader: 'owner', recipient: 'owner', useTeamRoles: false, expected: 'Líder de Proyecto', hours: 6 },
    { grade: TeamsGrade.EQUIPO_DE_ESTUDIANTES, teamLeader: 'member', projectLeader: 'owner', recipient: 'member', useTeamRoles: false, expected: 'Miembro Desarrollador de Proyecto', hours: 3 },
    { grade: TeamsGrade.SIN_GRADO, teamLeader: 'member', projectLeader: 'owner', recipient: 'member', useTeamRoles: true, expected: 'Líder de equipo', hours: 6 },
    { grade: TeamsGrade.SIN_GRADO, teamLeader: 'owner', projectLeader: 'member', recipient: 'member', useTeamRoles: true, expected: 'Miembro de equipo', hours: 3 },
    { grade: TeamsGrade.SIN_GRADO, teamLeader: 'member', projectLeader: 'owner', recipient: 'member', useTeamRoles: false, expected: 'Miembro Desarrollador de Proyecto', hours: 3 },
  ])('selects role using grade and mode: $grade, teamRoles=$useTeamRoles, $recipient', async ({ grade, teamLeader, projectLeader, recipient, useTeamRoles, expected, hours }) => {
    const ownerId = new Types.ObjectId(userId);
    const memberId = new Types.ObjectId();
    const recipientId = recipient === 'owner' ? ownerId : memberId;
    const team = {
      teamName: 'Equipo',
      grade,
      leader: teamLeader === 'member' ? memberId : ownerId,
      memberships: [
        { _id: new Types.ObjectId(), user: ownerId, status: 'ACTIVE', role: 'OWNER' },
        { _id: new Types.ObjectId(), user: memberId, status: 'ACTIVE', role: 'MEMBER' },
      ],
    };
    users.findOne.mockResolvedValue({ _id: recipientId, givenName: 'Ana', familyName: 'López' });
    users.find.mockReturnValue({ select: () => Promise.resolve([
      { _id: recipientId, givenName: 'Ana', familyName: 'López', type: UserType.MAESTRO },
    ]) });
    projects.findById.mockReturnValue({
      populate: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({ populate: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(projectId), owner: ownerId, team,
          leader: projectLeader === 'member' ? memberId : undefined,
          validationStatus: ProjectValidation.FIRST_VALIDATION,
          name: 'Proyecto', objective: 'Objetivo', status: ProjectStatus.IN_PROGRESS,
        }) }),
      }),
    });
    activities.find.mockReturnValue({ lean: () => Promise.resolve([]) });
    recognitions.findById.mockResolvedValue({
      userId: recipientId, projectId: new Types.ObjectId(projectId),
      issuedAt: new Date(), folio: '123', year: 2025, fileId: new Types.ObjectId(), useTeamRoles,
    });
    recognitions.findOneAndUpdate.mockResolvedValue({});
    jest.mocked(renderRecognition).mockResolvedValue(Buffer.from('%PDF'));
    const stream = Object.assign(new Writable({ write(_chunk, _encoding, callback) { callback(); } }), { id: new Types.ObjectId() });
    Object.defineProperty(service, 'bucket', { value: {
      openUploadStream: jest.fn().mockReturnValue(stream), delete: jest.fn().mockResolvedValue(undefined),
    } });

    await service.refresh('507f1f77bcf86cd799439014');
    expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({
      userTeamMembership: expected, customHours: hours,
    }));
  });

  describe('persisted role mode', () => {
    const id = '507f1f77bcf86cd799439014';
    const ownerId = new Types.ObjectId(userId);
    const team = {
      teamName: 'Equipo', grade: TeamsGrade.GRUPO_DE_INVESTIGACION, leader: ownerId,
      memberships: [{ _id: new Types.ObjectId(), user: ownerId, status: 'ACTIVE', role: 'OWNER' }],
    };
    const existing = {
      userId: ownerId, projectId: new Types.ObjectId(projectId), issuedAt: new Date(),
      folio: '123', year: 2025, fileId: new Types.ObjectId(), useTeamRoles: true,
    };

    beforeEach(() => {
      users.findOne.mockResolvedValue({ _id: ownerId, givenName: 'Ana', familyName: 'López' });
      users.find.mockReturnValue({ select: () => Promise.resolve([]) });
      projects.findById.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockReturnValue({ populate: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(projectId), owner: ownerId, team,
            validationStatus: ProjectValidation.FIRST_VALIDATION,
            name: 'Proyecto', objective: 'Objetivo', status: ProjectStatus.IN_PROGRESS,
          }) }),
        }),
      });
      activities.find.mockReturnValue({ lean: () => Promise.resolve([]) });
      recognitions.findById.mockResolvedValue(existing);
      recognitions.findOneAndUpdate.mockResolvedValue({});
      recognitions.create.mockResolvedValue({});
      jest.mocked(renderRecognition).mockResolvedValue(Buffer.from('%PDF'));
      jest.mocked(renderRecognitionDocx).mockResolvedValue(Buffer.from('docx'));
      const stream = Object.assign(new Writable({ write(_chunk, _encoding, callback) { callback(); } }), { id: new Types.ObjectId() });
      Object.defineProperty(service, 'bucket', { value: {
        openUploadStream: jest.fn().mockReturnValue(stream), delete: jest.fn().mockResolvedValue(undefined),
      } });
    });

    it('saves the chosen mode when issuing a document', async () => {
      await service.create({ userId, projectId, folio: '123', useTeamRoles: true });
      expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({ userTeamMembership: 'Líder de Grupo de Investigación' }));
      expect(recognitions.create).toHaveBeenCalledWith(expect.objectContaining({ useTeamRoles: true }));
    });

    it('defaults new and legacy documents to project roles', async () => {
      await service.create({ userId, projectId, folio: '123' });
      expect(renderRecognition).toHaveBeenLastCalledWith(expect.objectContaining({ userTeamMembership: 'Líder de Proyecto' }));
      expect(recognitions.create).toHaveBeenCalledWith(expect.objectContaining({ useTeamRoles: false }));
      recognitions.findById.mockResolvedValue({ ...existing, useTeamRoles: undefined });
      await service.getFileDocx(id);
      expect(renderRecognitionDocx).toHaveBeenCalledWith(expect.objectContaining({ userTeamMembership: 'Líder de Proyecto' }));
    });

    it('persists an explicit false on edit and uses project roles', async () => {
      await service.update(id, { useTeamRoles: false });
      expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({ userTeamMembership: 'Líder de Proyecto' }));
      expect(recognitions.findOneAndUpdate).toHaveBeenCalledWith(
        expect.any(Object), expect.objectContaining({ useTeamRoles: false }), { new: true },
      );
    });

    it('retains the chosen mode when refreshing and downloading DOCX', async () => {
      await service.refresh(id);
      expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({ userTeamMembership: 'Líder de Grupo de Investigación' }));
      expect(recognitions.findOneAndUpdate).toHaveBeenCalledWith(
        expect.any(Object), expect.objectContaining({ useTeamRoles: true }), { new: true },
      );
      await service.getFileDocx(id);
      expect(renderRecognitionDocx).toHaveBeenCalledWith(expect.objectContaining({ userTeamMembership: 'Líder de Grupo de Investigación' }));
    });

    it.each([
      { team: undefined, description: 'no team' },
      { team: { ...team, memberships: [] }, description: 'owner outside the team' },
      { team: { ...team, memberships: [{ ...team.memberships[0], status: 'PENDING' }] }, description: 'inactive membership' },
    ])('falls back to project roles with $description', async ({ team: projectTeam }) => {
      projects.findById.mockReturnValue({
        populate: jest.fn().mockReturnValue({
          populate: jest.fn().mockReturnValue({ populate: jest.fn().mockResolvedValue({
            _id: new Types.ObjectId(projectId), owner: ownerId, team: projectTeam,
            validationStatus: ProjectValidation.FIRST_VALIDATION,
            name: 'Proyecto', objective: 'Objetivo', status: ProjectStatus.IN_PROGRESS,
          }) }),
        }),
      });
      await service.refresh(id);
      expect(renderRecognition).toHaveBeenCalledWith(expect.objectContaining({
        userTeamMembership: 'Líder de Proyecto', customHours: 6,
      }));
    });
  });
});
