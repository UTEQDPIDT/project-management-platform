import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { DashboardPeriod, ImpactLevel, ProjectStatus, ProjectValidation, UserRole, UserType } from '@repo/types';
import { Connection, createConnection, Model, Types } from 'mongoose';
import { ActivitiesService } from '../activities/activities.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { FilesService } from '../files/files.service';
import { ProductsService } from '../products/products.service';
import { Event } from '../schemas/event.schema';
import { Project, ProjectSchema } from '../schemas/project.schema';
import { Team, TeamSchema } from '../schemas/team.schema';
import { User, UserSchema } from '../schemas/user.schema';
import { ThemedImpactArea, ThemedImpactAreaSchema } from '../schemas/themed-impact-area.schema';
import { PNDpriority, PNDprioritySchema } from '../schemas/pnd-priority.schema.seed';
import { SustainabilityGoal, SustainabilityGoalSchema } from '../schemas/sustainability-goal.schema.seed';
import { DevelopmentLine, DevelopmentLineSchema } from '../schemas/development-line.schema.seed';
import { DevelopmentLineSubcategory, DevelopmentLineSubcategorySchema } from '../schemas/development-line-subcategory.schema.seed';
import { Programa, ProgramaSchema } from '../schemas/project-programs.seed';
import { ProjectsService } from './projects.service';
import { TeamsService } from '../teams/teams.service';

// eslint-disable-next-line turbo/no-undeclared-env-vars
const mongoUri = process.env.PROJECT_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('individual project participants (MongoDB)', () => {
  let connection: Connection;
  let projects: Model<Project>;
  let users: Model<User>;
  let teams: Model<Team>;
  let service: ProjectsService;
  let dashboard: DashboardService;
  let teamService: TeamsService;
  const projectIds: Types.ObjectId[] = [];
  const teamIds: Types.ObjectId[] = [];
  const owner = new Types.ObjectId();
  const participant = new Types.ObjectId();

  beforeAll(async () => {
    connection = await createConnection(mongoUri!).asPromise();
    projects = connection.model(Project.name, ProjectSchema);
    users = connection.model(User.name, UserSchema);
    teams = connection.model(Team.name, TeamSchema);
    connection.model(ThemedImpactArea.name, ThemedImpactAreaSchema);
    connection.model(PNDpriority.name, PNDprioritySchema);
    connection.model(SustainabilityGoal.name, SustainabilityGoalSchema);
    connection.model(DevelopmentLine.name, DevelopmentLineSchema);
    connection.model(DevelopmentLineSubcategory.name, DevelopmentLineSubcategorySchema);
    connection.model(Programa.name, ProgramaSchema);
    await users.create([
      { _id: owner, email: `${owner}@example.test`, givenName: 'Owner', familyName: 'User', type: UserType.MAESTRO },
      { _id: participant, email: `${participant}@example.test`, givenName: 'Participant', familyName: 'User', type: UserType.ESTUDIANTE },
    ]);
    const module = await Test.createTestingModule({
      providers: [
        ProjectsService, DashboardService,
        { provide: getConnectionToken(), useValue: connection },
        { provide: getModelToken(Project.name), useValue: projects },
        { provide: getModelToken(User.name), useValue: users },
        { provide: getModelToken(Team.name), useValue: teams },
        { provide: getModelToken(Event.name), useValue: {} },
        { provide: ActivitiesService, useValue: {
          createOnBulk: jest.fn().mockResolvedValue([]),
          deleteManyByEntity: jest.fn().mockResolvedValue(undefined),
        } },
        { provide: FilesService, useValue: {
          findFilesForEntity: jest.fn().mockResolvedValue([]),
          deleteFilesForResource: jest.fn().mockResolvedValue(undefined),
        } },
        { provide: ProductsService, useValue: { deleteMany: jest.fn().mockResolvedValue(undefined) } },
      ],
    }).compile();
    service = module.get(ProjectsService);
    dashboard = module.get(DashboardService);
    teamService = new TeamsService(teams, users, projects, connection);
  });

  afterAll(async () => {
    await projects.deleteMany({ _id: { $in: projectIds } });
    await teams.deleteMany({ _id: { $in: teamIds } });
    await users.deleteMany({ _id: { $in: [owner, participant] } });
    await connection.close();
  });

  async function makeProject() {
    const id = new Types.ObjectId();
    projectIds.push(id);
    await projects.collection.insertOne({
      _id: id, name: 'Participant test', objective: 'Test', trlRating: 1,
      owner, status: ProjectStatus.PENDING, validationStatus: ProjectValidation.FIRST_VALIDATION,
      impactLevel: 'Local', startDate: new Date(2026, 1, 1),
    });
    return id.toString();
  }

  it('grants and revokes project access and counts individual participants', async () => {
    const id = await makeProject();
    await service.updateIndividualParticipant(id, {
      userId: participant.toString(), selected: true,
    }, owner.toString(), UserRole.USER);
    expect((await service.findAll(participant.toString(), UserRole.USER)).map((p) => p._id.toString()))
      .toContain(id);
    const project = await service.findOne(id, participant.toString(), UserRole.USER);
    expect(project.individualParticipants.map((user) => user._id.toString())).toEqual([participant.toString()]);
    expect((await dashboard.getProjectsDashboard(DashboardPeriod.C1, 2026)).kpis).toEqual(expect.objectContaining({
      studentsInProjects: 1, teachersInProjects: 1,
    }));
    await service.updateIndividualParticipant(id, {
      userId: participant.toString(), selected: false,
    }, owner.toString(), UserRole.USER);
    expect((await service.findAll(participant.toString(), UserRole.USER)).map((p) => p._id.toString()))
      .not.toContain(id);
    await expect(service.findOne(id, participant.toString(), UserRole.USER)).rejects.toThrow();
  });

  it('lists only selected team projects for a participating member', async () => {
    const teamId = new Types.ObjectId();
    const membershipId = new Types.ObjectId();
    teamIds.push(teamId);
    await teams.collection.insertOne({
      _id: teamId,
      teamName: 'Participant test team',
      memberships: [{ _id: membershipId, user: participant, role: 'MEMBER', status: 'ACTIVE' }],
    });
    const selectedId = await makeProject();
    const excludedId = await makeProject();
    await projects.updateOne({ _id: selectedId }, { $set: { team: teamId } });
    await projects.updateOne({ _id: excludedId }, {
      $set: { team: teamId, excludedTeamMemberships: [membershipId] },
    });

    const visibleIds = (await service.findAll(participant.toString(), UserRole.USER))
      .map((project) => project._id.toString());
    expect(visibleIds).toContain(selectedId);
    expect(visibleIds).not.toContain(excludedId);
    await expect(service.findOne(selectedId, participant.toString(), UserRole.USER)).resolves.toBeDefined();
    await expect(service.findOne(excludedId, participant.toString(), UserRole.USER)).rejects.toThrow();
    expect((await service.findAll(owner.toString(), UserRole.USER)).map((p) => p._id.toString()))
      .toEqual(expect.arrayContaining([selectedId, excludedId]));
  });

  it('cannot add an individual and link a team concurrently', async () => {
    const id = await makeProject();
    const teamId = new Types.ObjectId();
    teamIds.push(teamId);
    await teams.collection.insertOne({ _id: teamId, teamName: 'Concurrent link team', memberships: [] });
    await service.updateLeader(id, null, owner.toString(), UserRole.USER);
    const results = await Promise.allSettled([
      service.updateIndividualParticipant(id, {
        userId: participant.toString(), selected: true,
      }, owner.toString(), UserRole.USER),
      service.update(id, { team: teamId.toString() }, owner.toString(), UserRole.USER),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const project = (await projects.findById(id))!;
    expect(Boolean(project.team) && project.individualParticipants.length > 0).toBe(false);
  });

  it('lets the current leader manage participants and revokes that permission when replaced', async () => {
    const id = await makeProject();
    await expect(service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER))
      .rejects.toThrow('participante');
    await service.updateIndividualParticipant(id, {
      userId: participant.toString(), selected: true,
    }, owner.toString(), UserRole.USER);
    await service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER);
    await expect(service.updateIndividualParticipant(id, {
      userId: participant.toString(), selected: false,
    }, owner.toString(), UserRole.USER)).rejects.toThrow('líder');
    await service.update(id, { name: 'Updated by leader' }, participant.toString(), UserRole.USER);
    await service.updateLeader(id, owner.toString(), owner.toString(), UserRole.USER);
    await expect(service.update(id, { name: 'Former leader' }, participant.toString(), UserRole.USER))
      .rejects.toThrow();
    await expect(service.updateLeader(id, participant.toString(), participant.toString(), UserRole.USER))
      .rejects.toThrow();
    await service.updateLeader(id, null, owner.toString(), UserRole.USER);
    await service.updateIndividualParticipant(id, {
      userId: participant.toString(), selected: false,
    }, owner.toString(), UserRole.USER);
    const teamId = new Types.ObjectId();
    teamIds.push(teamId);
    await teams.collection.insertOne({ _id: teamId, teamName: 'Link target team', memberships: [] });
    await service.update(id, { team: teamId.toString() }, owner.toString(), UserRole.USER);
    expect((await projects.findById(id))?.leader).toBeNull();
  });

  it('coordinates individual removal with leader assignment', async () => {
    const id = await makeProject();
    await service.updateIndividualParticipant(id, {
      userId: participant.toString(), selected: true,
    }, owner.toString(), UserRole.USER);
    const results = await Promise.allSettled([
      service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER),
      service.updateIndividualParticipant(id, {
        userId: participant.toString(), selected: false,
      }, owner.toString(), UserRole.USER),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const project = (await projects.findById(id))!;
    if (project.leader?.toString() === participant.toString()) {
      expect(project.individualParticipants.some((user) => user._id.toString() === participant.toString())).toBe(true);
    } else {
      expect(project.individualParticipants).toHaveLength(0);
    }
  });

  it('allows the current project leader to delete the project, but not a former leader', async () => {
    const id = await makeProject();
    await service.updateIndividualParticipant(id, {
      userId: participant.toString(), selected: true,
    }, owner.toString(), UserRole.USER);
    await service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER);
    await service.updateLeader(id, owner.toString(), owner.toString(), UserRole.USER);
    await expect(service.remove(id, participant.toString(), UserRole.USER)).rejects.toThrow();
    await service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER);
    await service.remove(id, participant.toString(), UserRole.USER);
    expect(await projects.findById(id)).toBeNull();
  });

  it('initializes leadership according to participation when creating a project', async () => {
    const teamId = new Types.ObjectId();
    teamIds.push(teamId);
    await teams.collection.insertOne({
      _id: teamId, teamName: 'Creation test team',
      memberships: [{ _id: new Types.ObjectId(), user: participant, role: 'MEMBER', status: 'ACTIVE' }],
    });
    const data = {
      name: 'New project', objective: 'Objective', trlRating: 1, impactLevel: ImpactLevel.LOCAL,
      activities: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      impactAreas: [], prioritiesPND: [], sustainableObjectives: [], innovationLines: [],
      innovationLinesSubcategories: [], organization: '', relatedProjects: [],
      startDate: new Date(), endDate: new Date(), program: new Types.ObjectId().toString(),
    };
    const withoutTeam = await service.create({ ...data, team: null }, owner.toString());
    const memberCreated = await service.create({ ...data, team: teamId.toString() }, participant.toString());
    const outsiderCreated = await service.create({ ...data, team: teamId.toString() }, owner.toString());
    projectIds.push(withoutTeam._id, memberCreated._id, outsiderCreated._id);
    expect(withoutTeam.leader?.toString()).toBe(owner.toString());
    expect(memberCreated.leader?.toString()).toBe(participant.toString());
    expect(outsiderCreated.leader).toBeNull();
  });

  it('requires an active selected team participant and protects team leaders from removal', async () => {
    const teamId = new Types.ObjectId();
    const membershipId = new Types.ObjectId();
    teamIds.push(teamId);
    await teams.collection.insertOne({
      _id: teamId,
      teamName: 'Leadership test team',
      memberships: [
        { _id: new Types.ObjectId(), user: owner, role: 'OWNER', status: 'ACTIVE' },
        { _id: membershipId, user: participant, role: 'MEMBER', status: 'ACTIVE' },
        { _id: new Types.ObjectId(), user: new Types.ObjectId(), role: 'MEMBER', status: 'ACTIVE' },
        { _id: new Types.ObjectId(), user: new Types.ObjectId(), role: 'MEMBER', status: 'ACTIVE' },
      ],
    });
    const id = await makeProject();
    await projects.updateOne({ _id: id }, { $set: { team: teamId, excludedTeamMemberships: [membershipId] } });
    await expect(service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER))
      .rejects.toThrow('participante');
    await service.updateMember(id, { membershipId: membershipId.toString(), selected: true }, owner.toString(), UserRole.USER);
    await service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER);
    await expect(service.update(id, { team: null }, owner.toString(), UserRole.USER)).rejects.toThrow('líder');
    await expect(teamService.deleteTeam(teamId.toString(), owner.toString(), UserRole.USER)).rejects.toThrow('proyectos');
    await expect(service.updateMember(id, { membershipId: membershipId.toString(), selected: false }, owner.toString(), UserRole.USER))
      .rejects.toThrow('líder');
    await expect(teamService.removeMember(teamId.toString(), participant.toString(), owner.toString(), UserRole.USER))
      .rejects.toThrow('líder');
    await service.updateLeader(id, null, owner.toString(), UserRole.USER);
    await teamService.removeMember(teamId.toString(), participant.toString(), owner.toString(), UserRole.USER);
    await service.update(id, { team: null }, owner.toString(), UserRole.USER);
    await teamService.deleteTeam(teamId.toString(), owner.toString(), UserRole.USER);
  });

  it('coordinates simultaneous team removal and project leader assignment', async () => {
    const teamId = new Types.ObjectId();
    teamIds.push(teamId);
    await teams.collection.insertOne({
      _id: teamId,
      teamName: 'Leadership race test',
      memberships: [
        { _id: new Types.ObjectId(), user: owner, role: 'OWNER', status: 'ACTIVE' },
        { _id: new Types.ObjectId(), user: participant, role: 'MEMBER', status: 'ACTIVE' },
        { _id: new Types.ObjectId(), user: new Types.ObjectId(), role: 'MEMBER', status: 'ACTIVE' },
        { _id: new Types.ObjectId(), user: new Types.ObjectId(), role: 'MEMBER', status: 'ACTIVE' },
      ],
    });

    const id = await makeProject();
    await projects.updateOne({ _id: id }, { $set: { team: teamId } });
    const results = await Promise.allSettled([
      service.updateLeader(id, participant.toString(), owner.toString(), UserRole.USER),
      teamService.removeMember(teamId.toString(), participant.toString(), owner.toString(), UserRole.USER),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const project = (await projects.findById(id))!;
    const team = (await teams.findById(teamId))!;
    if (project.leader?.toString() === participant.toString()) {
      expect(team.memberships.some((membership) => membership.user.toString() === participant.toString())).toBe(true);
    } else {
      expect(team.memberships.some((membership) => membership.user.toString() === participant.toString())).toBe(false);
    }
  });

  it('does not link a project to a team that is being deleted', async () => {
    const teamId = new Types.ObjectId();
    teamIds.push(teamId);
    await teams.collection.insertOne({
      _id: teamId, teamName: 'Deletion race team',
      memberships: [{ _id: new Types.ObjectId(), user: owner, role: 'OWNER', status: 'ACTIVE' }],
    });
    const id = await makeProject();
    await service.updateLeader(id, null, owner.toString(), UserRole.USER);
    const results = await Promise.allSettled([
      service.update(id, { team: teamId.toString() }, owner.toString(), UserRole.USER),
      teamService.deleteTeam(teamId.toString(), owner.toString(), UserRole.USER),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const project = (await projects.findById(id))!;
    if (project.team) {
      expect(await teams.exists({ _id: teamId })).not.toBeNull();
    } else {
      expect(await teams.exists({ _id: teamId })).toBeNull();
    }
  });
});
