import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@repo/types';
import { Connection, createConnection, Model, Types } from 'mongoose';
import { Team, TeamSchema } from '../schemas/team.schema';
import { User, UserSchema } from '../schemas/user.schema';
import { Project, ProjectSchema } from '../schemas/project.schema';
import { TeamsService } from './teams.service';

// These integration tests are run directly with Jest, not through Turbo.
// eslint-disable-next-line turbo/no-undeclared-env-vars
const mongoUri = process.env.TEAM_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('team minimum membership (MongoDB)', () => {
  let connection: Connection;
  let teams: Model<Team>;
  let users: Model<User>;
  let service: TeamsService;
  const createdIds: Types.ObjectId[] = [];
  const owner = new Types.ObjectId();
  const member1 = new Types.ObjectId();
  const member2 = new Types.ObjectId();
  const member3 = new Types.ObjectId();
  const collaborator = new Types.ObjectId();

  beforeAll(async () => {
    connection = await createConnection(mongoUri!).asPromise();
    teams = connection.model(Team.name, TeamSchema);
    users = connection.model(User.name, UserSchema);
    service = new TeamsService(teams, users, connection.model(Project.name, ProjectSchema), connection);
  });

  afterAll(async () => {
    await teams.deleteMany({ _id: { $in: createdIds } });
    await connection.close();
  });

  async function makeTeam(extra: Array<{
    user: Types.ObjectId;
    role: 'MEMBER' | 'COLLABORATOR';
    status: 'ACTIVE' | 'PENDING';
  }> = []) {
    const team = await teams.create({
      teamName: `minimum-test-${new Types.ObjectId()}`,
      memberships: [
        { user: owner, role: 'OWNER', status: 'ACTIVE' },
        { user: member1, role: 'MEMBER', status: 'ACTIVE' },
        { user: member2, role: 'MEMBER', status: 'ACTIVE' },
        ...extra,
      ],
    });
    createdIds.push(team._id as Types.ObjectId);
    return team.id as string;
  }

  const remove = (teamId: string, user: Types.ObjectId) =>
    service.removeMember(teamId, user.toString(), owner.toString(), UserRole.USER);

  it('prevents removal below three; collaborators and pending members do not count', async () => {
    const id = await makeTeam([
      { user: collaborator, role: 'COLLABORATOR', status: 'ACTIVE' },
      { user: member3, role: 'MEMBER', status: 'PENDING' },
    ]);
    await expect(remove(id, member1)).rejects.toBeInstanceOf(BadRequestException);
    await expect(remove(id, member3)).resolves.toBeDefined();
    expect((await teams.findById(id))!.memberships).toHaveLength(4);
  });

  it('allows removal when at least three active members remain', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    await expect(remove(id, member1)).resolves.toBeDefined();
    expect((await teams.findById(id))!.memberships).toHaveLength(3);
  });

  it('enforces the minimum atomically for simultaneous removals', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    const results = await Promise.allSettled([remove(id, member1), remove(id, member2)]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect((await teams.findById(id))!.memberships).toHaveLength(3);
  });

  it('prevents conversion of a required member into a collaborator or the owner into another role', async () => {
    const id = await makeTeam();
    await expect(service.addCollaborators(id, [member1.toString()]))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(service.addMembers(id, [owner.toString()]))
      .rejects.toBeInstanceOf(BadRequestException);
    expect((await teams.findById(id))!.memberships.map((m) => m.role))
      .toEqual(['OWNER', 'MEMBER', 'MEMBER']);
  });

  it('allows member-to-collaborator conversion when three members remain', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    await expect(service.addCollaborators(id, [member3.toString()])).resolves.toBeDefined();
    expect((await teams.findById(id))!.memberships.map((m) => m.role))
      .toEqual(['OWNER', 'MEMBER', 'MEMBER', 'COLLABORATOR']);
  });

  it('does not count duplicate memberships as separate people', async () => {
    const id = await makeTeam([{ user: member1, role: 'MEMBER', status: 'ACTIVE' }]);
    await expect(remove(id, member2)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('treats a legacy membership without a status as active', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    await teams.collection.updateOne(
      { _id: new Types.ObjectId(id), 'memberships.user': member3 },
      { $unset: { 'memberships.$.status': '' } },
    );
    await expect(remove(id, member1)).resolves.toBeDefined();
    await expect(remove(id, member2)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects editing an undersized team without enough new active members', async () => {
    const team = await teams.create({
      teamName: `minimum-test-${new Types.ObjectId()}`,
      memberships: [
        { user: owner, role: 'OWNER', status: 'ACTIVE' },
        { user: member1, role: 'MEMBER', status: 'ACTIVE' },
      ],
    });
    createdIds.push(team._id as Types.ObjectId);
    const id = team.id as string;
    await expect(service.updateTeam(id, { summary: 'Updated' }, owner.toString(), UserRole.USER))
      .rejects.toThrow('El equipo debe tener al menos 3 integrantes activos');
    expect((await teams.findById(id))!.summary).not.toBe('Updated');
    await expect(remove(id, member1)).rejects.toBeInstanceOf(BadRequestException);
    await service.addMembers(id, [member2.toString()]);
    expect((await teams.findById(id))!.memberships).toHaveLength(3);
    await expect(service.updateTeam(id, { summary: 'Updated' }, owner.toString(), UserRole.USER))
      .resolves.toBeDefined();
  });

  it('allows an undersized team to be fixed in the same update', async () => {
    const newMember = new Types.ObjectId();
    await users.create({ _id: newMember, email: `${newMember}@example.test` });
    try {
      const team = await teams.create({
        teamName: `minimum-test-${new Types.ObjectId()}`,
        memberships: [
          { user: owner, role: 'OWNER', status: 'ACTIVE' },
          { user: member1, role: 'MEMBER', status: 'ACTIVE' },
          { user: member2, role: 'MEMBER', status: 'PENDING' },
          { user: collaborator, role: 'COLLABORATOR', status: 'ACTIVE' },
        ],
      });
      createdIds.push(team._id as Types.ObjectId);
      const id = team.id as string;
      await expect(service.updateTeam(id, { summary: 'Updated' }, owner.toString(), UserRole.USER))
        .rejects.toBeInstanceOf(BadRequestException);
      await expect(service.updateTeam(
        id, { summary: 'Updated', members: [newMember.toString()] },
        owner.toString(), UserRole.USER,
      )).resolves.toBeDefined();
      const updated = (await teams.findById(id))!;
      expect(updated.summary).toBe('Updated');
      expect(updated.memberships.find((m) => m.user.toString() === newMember.toString())?.status)
        .toBe('ACTIVE');
      expect(updated.memberships.find((m) => m.user.toString() === member2.toString())?.status)
        .toBe('PENDING');
    } finally {
      await users.deleteOne({ _id: newMember });
    }
  });

  it('does not save updates that convert a required member to a collaborator', async () => {
    const id = await makeTeam();
    await expect(service.updateTeam(
      id, { summary: 'Updated', collaborators: [member1.toString()] },
      owner.toString(), UserRole.USER,
    )).rejects.toBeInstanceOf(BadRequestException);
    expect((await teams.findById(id))!.memberships.map((m) => m.role))
      .toEqual(['OWNER', 'MEMBER', 'MEMBER']);
  });

  it('does not reintroduce a member removed concurrently with an edit', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    const results = await Promise.allSettled([
      service.updateTeam(id, { summary: 'Updated' }, owner.toString(), UserRole.USER),
      remove(id, member3),
    ]);
    expect(results[1].status).toBe('fulfilled');
    const updated = (await teams.findById(id))!;
    expect(updated.memberships).toHaveLength(3);
    expect(updated.memberships.some((m) => m.user.toString() === member3.toString()))
      .toBe(false);
  });

  it('assigns only active members and allows the current leader to reassign leadership', async () => {
    const id = await makeTeam([
      { user: member3, role: 'MEMBER', status: 'PENDING' },
      { user: collaborator, role: 'COLLABORATOR', status: 'ACTIVE' },
    ]);
    await expect(service.updateLeader(id, member3.toString(), owner.toString(), UserRole.USER))
      .rejects.toBeInstanceOf(BadRequestException);
    await expect(service.updateLeader(id, collaborator.toString(), owner.toString(), UserRole.USER))
      .rejects.toBeInstanceOf(BadRequestException);
    await service.updateLeader(id, member1.toString(), owner.toString(), UserRole.USER);
    expect((await teams.findById(id))!.leader?.toString()).toBe(member1.toString());
    await service.updateLeader(id, member2.toString(), member1.toString(), UserRole.USER);
    await expect(service.updateLeader(id, member1.toString(), member1.toString(), UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    await service.updateLeader(id, owner.toString(), owner.toString(), UserRole.USER);
    expect((await teams.findById(id))!.leader?.toString()).toBe(owner.toString());
  });

  it('grants management to the current leader and revokes it after reassignment', async () => {
    const pending = new Types.ObjectId();
    const id = await makeTeam([
      { user: member3, role: 'MEMBER', status: 'PENDING' },
      { user: pending, role: 'MEMBER', status: 'PENDING' },
      { user: collaborator, role: 'COLLABORATOR', status: 'ACTIVE' },
    ]);
    const currentLeader = member1.toString();
    await service.updateLeader(id, currentLeader, owner.toString(), UserRole.USER);
    await service.updateTeam(id, { summary: 'Leader edit' }, currentLeader, UserRole.USER);
    await service.acceptRequest(id, member3.toString(), currentLeader, UserRole.USER);
    expect((await teams.findById(id))!.memberships.find((m) => m.user.toString() === member3.toString())?.status)
      .toBe('ACTIVE');
    await service.rejectRequest(id, pending.toString(), currentLeader, UserRole.USER);
    await service.addMembersAsActor(id, [collaborator.toString()], currentLeader, UserRole.USER);
    expect((await teams.findById(id))!.memberships.find((m) => m.user.toString() === collaborator.toString())?.role)
      .toBe('MEMBER');
    expect((await teams.findById(id))!.memberships.find((m) => m.user.toString() === currentLeader)?.role)
      .toBe('MEMBER');
    await service.removeMember(id, collaborator.toString(), currentLeader, UserRole.USER);
    await service.updateLeader(id, member2.toString(), currentLeader, UserRole.USER);

    await expect(service.updateTeam(id, { summary: 'Former leader' }, currentLeader, UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.addMembersAsActor(id, [collaborator.toString()], currentLeader, UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.acceptRequest(id, pending.toString(), currentLeader, UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.removeMember(id, member3.toString(), currentLeader, UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.deleteTeam(id, currentLeader, UserRole.USER))
      .rejects.toBeInstanceOf(ForbiddenException);
    await service.updateTeam(id, { summary: 'Creator edit' }, owner.toString(), UserRole.USER);
    await service.deleteTeam(id, member2.toString(), UserRole.USER);
    expect(await teams.findById(id)).toBeNull();
  });

  it('accepts legacy active membership statuses when assigning a leader', async () => {
    const id = await makeTeam();
    await teams.updateOne({ _id: id }, { $set: { isPrivate: true } });
    await teams.collection.updateOne(
      { _id: new Types.ObjectId(id), 'memberships.user': member1 },
      { $set: { 'memberships.$.status': ' active ' } },
    );
    await service.updateLeader(id, member1.toString(), owner.toString(), UserRole.USER);
    await expect(service.findOne(id, member1.toString(), UserRole.USER)).resolves.toBeDefined();
    expect((await service.findByUser(member1.toString())).some((team) => team.id === id)).toBe(true);
    await teams.collection.updateOne(
      { _id: new Types.ObjectId(id), 'memberships.user': member2 },
      { $unset: { 'memberships.$.status': '' } },
    );
    await service.updateLeader(id, member2.toString(), owner.toString(), UserRole.ADMIN);
    expect((await teams.findById(id))!.leader?.toString()).toBe(member2.toString());
  });

  it('requires reassignment before removing or converting the leader', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    await service.updateLeader(id, member1.toString(), owner.toString(), UserRole.USER);
    await expect(remove(id, member1)).rejects.toThrow('Selecciona otro líder');
    await expect(service.addCollaborators(id, [member1.toString()])).rejects.toThrow('Selecciona otro líder');
    await expect(service.updateTeam(id, { collaborators: [member1.toString()] }, owner.toString(), UserRole.USER))
      .rejects.toThrow('Selecciona otro líder');
    await service.updateLeader(id, owner.toString(), owner.toString(), UserRole.USER);
    await expect(remove(id, member1)).resolves.toBeDefined();
  });

  it('does not remove a member concurrently assigned as leader', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    const results = await Promise.allSettled([
      service.updateLeader(id, member3.toString(), owner.toString(), UserRole.USER),
      remove(id, member3),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const team = (await teams.findById(id))!;
    if (team.leader?.equals(member3)) {
      expect(team.memberships.some((membership) => membership.user.toString() === member3.toString())).toBe(true);
    }
  });

  it('does not convert a member concurrently assigned as leader', async () => {
    const id = await makeTeam([{ user: member3, role: 'MEMBER', status: 'ACTIVE' }]);
    await Promise.allSettled([
      service.updateLeader(id, member3.toString(), owner.toString(), UserRole.USER),
      service.updateTeam(id, { collaborators: [member3.toString()] }, owner.toString(), UserRole.USER),
    ]);
    const team = (await teams.findById(id))!;
    if (team.leader?.equals(member3)) {
      expect(team.memberships.find((membership) => membership.user.toString() === member3.toString())?.role)
        .toBe('MEMBER');
    }
  });
});
