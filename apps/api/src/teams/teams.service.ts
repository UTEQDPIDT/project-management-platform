import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Team } from '../schemas/team.schema';
import { User } from '../schemas/user.schema';
import { Connection, Model, Types } from 'mongoose';
import { Project } from '../schemas/project.schema';
import { UserRole } from '@repo/types';
import { AccessDeniedException } from '../common/security/access-denied.exception';
import { AccessDeniedReason } from '../common/security/access-denied-reason.enum';

@Injectable()
export class TeamsService {
  constructor(
    @InjectModel(Team.name) private teamModel: Model<Team>,
    @InjectModel(User.name) private userModel: Model<User>,
    @InjectModel(Project.name) private projectModel: Model<Project>,
    @InjectConnection() private connection: Connection,
  ) {}

  private readonly minimumMembersMessage =
    'El equipo debe tener al menos 3 integrantes activos, incluido el líder.';

  private readonly leaderRemovalMessage =
    'Selecciona otro líder antes de retirar o cambiar el rol del líder actual.';

  private memberRemovalGuard(userId: string) {
    const activeMembers = {
      $filter: {
        input: { $ifNull: ['$memberships', []] },
        as: 'membership',
        cond: {
          $and: [
            { $in: ['$$membership.role', ['OWNER', 'MEMBER']] },
            {
              $eq: [
                { $toUpper: { $trim: { input: { $ifNull: ['$$membership.status', 'ACTIVE'] } } } },
                'ACTIVE',
              ],
            },
          ],
        },
      },
    };
    const countDistinct = (input: unknown) => ({
      $size: {
        $setUnion: [
          { $map: { input, as: 'membership', in: '$$membership.user' } },
          [],
        ],
      },
    });
    const remaining = {
      $filter: {
        input: '$$activeMembers',
        as: 'membership',
        cond: {
          $not: [{
            $and: [
              { $eq: ['$$membership.role', 'MEMBER'] },
              { $eq: [{ $toString: '$$membership.user' }, userId.toLowerCase()] },
            ],
          }],
        },
      },
    };
    return {
      $let: {
        vars: { activeMembers },
        in: {
          $or: [
            { $eq: [countDistinct('$$activeMembers'), countDistinct(remaining)] },
            { $gte: [countDistinct(remaining), 3] },
          ],
        },
      },
    };
  }

  private toId(value: unknown): string | null {
    if (value === null || value === undefined) {
      return null;
    }

    if (typeof value === 'string') {
      return value;
    }

    if (
      typeof value === 'object' &&
      '_id' in (value as Record<string, unknown>)
    ) {
      const nestedId = (value as { _id: unknown })._id;
      if (nestedId !== value) {
        return this.toId(nestedId);
      }
    }

    if (typeof value === 'object') {
      const objectIdLike = value as {
        toHexString?: () => string;
        toString?: () => string;
      };

      if (typeof objectIdLike.toHexString === 'function') {
        return objectIdLike.toHexString();
      }

      if (typeof objectIdLike.toString === 'function') {
        const normalized = objectIdLike.toString().trim();
        const looksLikeSerializedDoc =
          normalized.startsWith('{') || normalized.includes('\n');

        if (normalized && normalized !== '[object Object]' && !looksLikeSerializedDoc) {
          return normalized;
        }
      }
    }

    return null;
  }

  private async upsertMemberships(
    teamId: string,
    userIds: string[],
    role: 'MEMBER' | 'COLLABORATOR',
    actor?: { id: string; role: UserRole },
  ) {
    const team = await this.teamModel.findById(teamId);
    if (!team) throw new NotFoundException();

    const existingMemberships = new Map(
      team.memberships
        .map((membership) => [this.toId(membership.user), membership] as const)
        .filter(([id]) => Boolean(id))
        .map(([id, membership]) => [id as string, membership]),
    );

    const membershipsToInsert: Array<{
      user: string;
      role: 'MEMBER' | 'COLLABORATOR';
      status: 'ACTIVE';
    }> = [];

    for (const userId of userIds) {
      const existingMembership = existingMemberships.get(userId);

      if (!existingMembership) {
        membershipsToInsert.push({
          user: userId,
          role,
          status: 'ACTIVE',
        });
        continue;
      }

      if (
        existingMembership.status !== 'ACTIVE' ||
        existingMembership.role !== role
      ) {
        const result = await this.teamModel.updateOne(
          {
            _id: teamId,
            ...this.managementFilter(actor),
            memberships: { $elemMatch: { user: userId, role: { $ne: 'OWNER' } } },
            ...(role === 'COLLABORATOR'
              ? { $expr: this.memberRemovalGuard(userId), leader: { $ne: userId } }
              : {}),
          },
          {
            $set: {
              'memberships.$.role': role,
              'memberships.$.status': 'ACTIVE',
            },
          },
        );
        if (result.matchedCount === 0) {
          if (actor) await this.ensureCanManageTeam(teamId, actor.id, actor.role);
          if (role === 'COLLABORATOR') {
            const currentTeam = await this.teamModel.findById(teamId).select('leader');
            if (this.toId(currentTeam?.leader) === userId.toLowerCase()) {
              throw new BadRequestException(this.leaderRemovalMessage);
            }
          }
          throw new BadRequestException(
            existingMembership.role === 'OWNER'
              ? 'No se puede cambiar el rol del creador del equipo.'
              : this.minimumMembersMessage,
          );
        }
      }
    }

    if (membershipsToInsert.length > 0) {
      const updated = await this.teamModel.findOneAndUpdate({ _id: teamId, ...this.managementFilter(actor) }, {
        $push: { memberships: { $each: membershipsToInsert } },
      });
      if (!updated) {
        if (actor) await this.ensureCanManageTeam(teamId, actor.id, actor.role);
        throw new ConflictException('El equipo cambió; vuelve a cargarlo e inténtalo de nuevo.');
      }
    }
  }

  private activeMembershipFilter(userId: string) {
    return {
      memberships: {
        $elemMatch: {
          user: userId,
          $or: [
            { status: 'ACTIVE' },
            { status: { $regex: /^\s*active\s*$/i } },
            { status: { $exists: false } },
            { status: null },
          ],
        },
      },
    };
  }

  private isActiveMembershipStatus(status: unknown): boolean {
    if (status === undefined || status === null) {
      return true;
    }

    if (typeof status !== 'string') {
      return false;
    }

    return status.trim().toUpperCase() === 'ACTIVE';
  }

  private isActiveMember(team: Team, userId: string): boolean {
    return team.memberships.some(
      (membership) =>
        this.toId(membership.user) === userId &&
        this.isActiveMembershipStatus(membership.status),
    );
  }

  private canManage(team: Pick<Team, 'memberships' | 'leader'>, userId: string): boolean {
    return team.memberships.some(
      (membership) =>
        this.toId(membership.user) === userId &&
        (membership.role === 'OWNER' ||
          (membership.role === 'MEMBER' && this.toId(team.leader) === userId)) &&
        this.isActiveMembershipStatus(membership.status),
    );
  }

  private managementFilter(actor?: { id: string; role: UserRole }): Record<string, unknown> {
    if (!actor || actor.role === UserRole.ADMIN) return {};
    const activeStatus = [
      { status: { $regex: /^\s*active\s*$/i } },
      { status: { $exists: false } },
      { status: null },
    ];
    return {
      $or: [
        { memberships: { $elemMatch: { user: actor.id, role: 'OWNER', $or: activeStatus } } },
        {
          leader: actor.id,
          memberships: { $elemMatch: { user: actor.id, role: 'MEMBER', $or: activeStatus } },
        },
      ],
    };
  }

  private async ensureCanManageTeam(
    teamId: string,
    actorId: string,
    actorRole: UserRole,
  ): Promise<Team> {
    const team = await this.teamModel.findById(teamId).select('memberships isPrivate leader');

    if (!team) {
      throw new NotFoundException(`Team with ID: ${teamId} not found`);
    }

    if (actorRole === UserRole.ADMIN || this.canManage(team, actorId)) {
      return team;
    }

    throw new AccessDeniedException({
      reason: AccessDeniedReason.TEAM_MANAGE_FORBIDDEN,
      message: 'Only the team creator, current leader or an admin can manage this team.',
      resourceType: 'team',
      resourceId: teamId,
      actorId,
      actorRole,
    });
  }

  private async ensureCanViewTeam(
    teamId: string,
    actorId: string,
    actorRole: UserRole,
  ): Promise<Team> {
    const team = await this.teamModel
      .findById(teamId)
      .populate('division')
      .populate('memberships.user')
      .exec();

    if (!team) {
      throw new NotFoundException(`Team with ID: ${teamId} not found`);
    }

    if (actorRole === UserRole.ADMIN || !team.isPrivate) {
      return team;
    }

    const isAssignedMember = await this.teamModel.exists({
      _id: teamId,
      ...this.activeMembershipFilter(actorId),
    });

    if (isAssignedMember) {
      return team;
    }

    throw new AccessDeniedException({
      reason: AccessDeniedReason.TEAM_VIEW_FORBIDDEN,
      message: 'You are not allowed to view this team.',
      resourceType: 'team',
      resourceId: teamId,
      actorId,
      actorRole,
    });
  }

  async create(createTeamDto: CreateTeamDto, userId: string) {
    const members = createTeamDto.members ?? [];
    const collaborators = createTeamDto.collaborators ?? [];
    const normalizedIds = [userId, ...members, ...collaborators].map((id) =>
      id.toLowerCase(),
    );
    if (new Set(normalizedIds).size !== normalizedIds.length) {
      throw new BadRequestException('Cada integrante debe ser una persona distinta.');
    }
    if (members.length < 2) {
      throw new BadRequestException(this.minimumMembersMessage);
    }
    const memberCount = await this.userModel.countDocuments({
      _id: { $in: members },
    });
    if (memberCount !== members.length) {
      throw new BadRequestException('Uno o más miembros no existen.');
    }
    try {
      // Build memberships array
      const memberships = [
        {
          user: userId,
          role: 'OWNER',
          status: 'ACTIVE',
        },
      ];

      if (Array.isArray(createTeamDto.members)) {
        memberships.push(
          ...createTeamDto.members.map((id: string) => ({
            user: id,
            role: 'MEMBER',
            status: 'ACTIVE',
          })),
        );
      }

      if (Array.isArray(createTeamDto.collaborators)) {
        memberships.push(
          ...createTeamDto.collaborators.map((id: string) => ({
            user: id,
            role: 'COLLABORATOR',
            status: 'ACTIVE',
          })),
        );
      }

      const teamData = {
        ...createTeamDto,
        memberships,
        leader: userId,
      };

      // Remove members/collaborators from top-level dto before saving
      delete teamData.members;
      delete teamData.collaborators;

      const createdTeam = await this.teamModel.create(teamData);

      return {
        id: createdTeam._id.toString(),
        message: 'Team created successfully',
      };
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new BadRequestException('Team with this name already exists');
      }
      throw new BadRequestException(err?.message || 'Failed to create team');
    }
  }

  async findAll({
    userId,
    userRole,
    isPrivate,
  }: {
    userId?: string;
    userRole?: UserRole;
    isPrivate?: boolean;
  }) {
    if (!userId) {
      return [];
    }

    let filter: Record<string, unknown>;

    if (userRole === UserRole.ADMIN) {
      filter = isPrivate === undefined ? {} : { isPrivate };
    } else if (isPrivate === true) {
      filter = {
        $and: [{ isPrivate: true }, this.activeMembershipFilter(userId)],
      };
    } else if (isPrivate === false) {
      // Keep visibility of assigned private teams while browsing public teams.
      filter = {
        $or: [{ isPrivate: false }, this.activeMembershipFilter(userId)],
      };
    } else {
      filter = {
        $or: [
          { isPrivate: false },
          this.activeMembershipFilter(userId),
        ],
      };
    }

    return this.teamModel
      .find(filter)
      .populate('memberships.user')
      .populate('division')
      .exec();
  }

  async findByUser(userId: string) {
    return this.teamModel
      .find(this.activeMembershipFilter(userId))
      .populate('memberships.user')
      .populate('division')
      .exec();
  }

  async findOne(id: string, actorId: string, actorRole: UserRole): Promise<Team> {
    return this.ensureCanViewTeam(id, actorId, actorRole);
  }

  async findOwnedByUser(userId: string): Promise<Team[]> {
    return this.teamModel
      .find({
        memberships: {
          $elemMatch: {
            user: userId,
            role: 'OWNER',
            $or: [{ status: 'ACTIVE' }, { status: { $exists: false } }],
          },
        },
      })
      .populate('division')
      .populate('memberships.user')
      .exec();
  }

  async updateTeam(
    id: string,
    updateTeamDto: UpdateTeamDto,
    userId: string,
    userRole: string,
  ) {
    try {
      const existingTeam = await this.teamModel
        .findById(id)
        .select('memberships leader')
        .lean()
        .exec();

      if (!existingTeam) {
        throw new NotFoundException(`Team with ID: ${id} not found`);
      }

      const isAdmin = userRole === UserRole.ADMIN;

      if (!this.canManage(existingTeam, userId) && !isAdmin) {
        throw new ForbiddenException('Only the team creator, current leader or an admin can edit this team.');
      }

      const { members = [], collaborators = [], ...teamData } = updateTeamDto;
      const memberIds = [...new Set(members.map((memberId) => memberId.toLowerCase()))];
      const collaboratorIds = [...new Set(collaborators.map((memberId) => memberId.toLowerCase()))];
      if (collaboratorIds.includes(this.toId(existingTeam.leader) ?? '')) {
        throw new BadRequestException(this.leaderRemovalMessage);
      }
      const memberships: Array<Record<string, unknown>> = existingTeam.memberships.map(
        (membership) => ({ ...membership }),
      );
      const missingMemberIds = memberIds.filter(
        (memberId) => !memberships.some((membership) => this.toId(membership.user) === memberId),
      );
      if (missingMemberIds.length > 0) {
        const foundMembers = await this.userModel.countDocuments({
          _id: { $in: missingMemberIds },
        });
        if (foundMembers !== missingMemberIds.length) {
          throw new BadRequestException('Uno o más miembros no existen.');
        }
      }

      for (const [ids, role] of [
        [memberIds, 'MEMBER'],
        [collaboratorIds, 'COLLABORATOR'],
      ] as const) {
        for (const memberId of ids) {
          const membership = memberships.find((entry) => this.toId(entry.user) === memberId);
          if (membership) {
            if (membership.role === 'OWNER') {
              throw new BadRequestException('No se puede cambiar el rol del creador del equipo.');
            }
            membership.role = role;
            membership.status = 'ACTIVE';
          } else {
            memberships.push({ user: memberId, role, status: 'ACTIVE' });
          }
        }
      }

      const activeMembers = new Set(
        memberships
          .filter(
            (membership) =>
              (membership.role === 'OWNER' || membership.role === 'MEMBER') &&
              this.isActiveMembershipStatus(membership.status),
          )
          .map((membership) => this.toId(membership.user))
          .filter((memberId): memberId is string => memberId !== null),
      );
      if (activeMembers.size < 3) {
        throw new BadRequestException(this.minimumMembersMessage);
      }

      const updatedTeam = await this.teamModel.findOneAndUpdate(
        {
          _id: id,
          leader: existingTeam.leader ?? null,
          $expr: { $eq: ['$memberships', { $literal: existingTeam.memberships }] },
        },
        { $set: { ...teamData, memberships } },
        { new: true, runValidators: true },
      ).exec();
      if (!updatedTeam) {
        throw new ConflictException(
          'El equipo cambió mientras se editaba. Actualiza la página e inténtalo de nuevo.',
        );
      }
      return updatedTeam;
    } catch (err: any) {
      if (err instanceof BadRequestException || err instanceof ForbiddenException ||
          err instanceof NotFoundException || err instanceof ConflictException) {
        throw err;
      }
      if (err.code === 11000) {
        throw new BadRequestException('Team with this name already exists');
      }
      throw new BadRequestException(err.message);
    }
  }

  async addCollaborators(teamId: string, userIds: string[], actor?: { id: string; role: UserRole }) {
    await this.upsertMemberships(teamId, userIds, 'COLLABORATOR', actor);

    return { id: teamId, message: 'Collaborators added successfully' };
  }

  async updateLeader(teamId: string, userId: string, actorId: string, actorRole: UserRole) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new BadRequestException('Identificador de usuario inválido.');
    }
    await this.ensureCanManageTeam(teamId, actorId, actorRole);
    const result = await this.teamModel.updateOne(
      {
        _id: teamId,
        ...this.managementFilter({ id: actorId, role: actorRole }),
        memberships: {
          $elemMatch: {
            user: userId,
            role: { $in: ['OWNER', 'MEMBER'] },
            $or: [
              { status: { $regex: /^\s*active\s*$/i } },
              { status: { $exists: false } },
              { status: null },
            ],
          },
        },
      },
      { $set: { leader: userId } },
    );
    if (result.matchedCount === 0) {
      await this.ensureCanManageTeam(teamId, actorId, actorRole);
      throw new BadRequestException('El líder debe ser un integrante activo del equipo.');
    }
    return { id: teamId, leader: userId };
  }

  async addCollaboratorsAsActor(
    teamId: string,
    userIds: string[],
    actorId: string,
    actorRole: UserRole,
  ) {
    await this.ensureCanManageTeam(teamId, actorId, actorRole);

    return this.addCollaborators(teamId, userIds, { id: actorId, role: actorRole });
  }

  async addMembers(teamId: string, userIds: string[], actor?: { id: string; role: UserRole }) {
    await this.upsertMemberships(teamId, userIds, 'MEMBER', actor);

    return { id: teamId, message: 'Members added successfully' };
  }

  async addMembersAsActor(
    teamId: string,
    userIds: string[],
    actorId: string,
    actorRole: UserRole,
  ) {
    await this.ensureCanManageTeam(teamId, actorId, actorRole);

    return this.addMembers(teamId, userIds, { id: actorId, role: actorRole });
  }

  async sendTeamRequest(teamId: string, userId: string) {
    const team = await this.teamModel.findById(teamId);
    if (!team) throw new NotFoundException();

    const alreadyExists = team.memberships.some(
      (m) => m.user.toString() === userId,
    );

    if (alreadyExists) {
      throw new BadRequestException('User already related to team');
    }

    await this.teamModel.findByIdAndUpdate(teamId, {
      $push: {
        memberships: {
          user: userId,
          role: 'MEMBER',
          status: 'PENDING',
        },
      },
    });

    return { id: teamId, message: 'Team request sent successfully' };
  }

  async acceptRequest(
    teamId: string,
    userId: string,
    actorId: string,
    actorRole: UserRole,
  ) {
    await this.ensureCanManageTeam(teamId, actorId, actorRole);

    const result = await this.teamModel.findOneAndUpdate(
      {
        _id: teamId,
        ...this.managementFilter({ id: actorId, role: actorRole }),
        memberships: {
          $elemMatch: {
            user: userId,
            status: 'PENDING',
          },
        },
      },
      {
        $set: {
          'memberships.$.status': 'ACTIVE',
        },
      },
    );

    if (!result) {
      await this.ensureCanManageTeam(teamId, actorId, actorRole);
      throw new NotFoundException('Pending request not found');
    }

    return { id: teamId, message: 'Team request accepted successfully' };
  }

  async rejectRequest(
    teamId: string,
    userId: string,
    actorId: string,
    actorRole: UserRole,
  ) {
    await this.ensureCanManageTeam(teamId, actorId, actorRole);

    const result = await this.teamModel.findOneAndUpdate({
      _id: teamId,
      ...this.managementFilter({ id: actorId, role: actorRole }),
    }, {
      $pull: {
        memberships: {
          user: userId,
          status: 'PENDING',
        },
      },
    });

    if (!result) {
      await this.ensureCanManageTeam(teamId, actorId, actorRole);
      throw new ConflictException('El equipo cambió; vuelve a cargarlo e inténtalo de nuevo.');
    }

    return { id: teamId, message: 'Team request rejected successfully' };
  }

  async removeMember(
    teamId: string,
    userId: string,
    actorId: string,
    actorRole: UserRole,
  ) {
    await this.ensureCanManageTeam(teamId, actorId, actorRole);

    await this.removeProjectParticipantFromTeam(teamId, userId, actorId, actorRole, 'MEMBER');
    return { id: teamId, message: 'Member removed successfully' };
  }

  private async removeProjectParticipantFromTeam(
    teamId: string, userId: string, actorId: string, actorRole: UserRole,
    role: 'MEMBER' | 'COLLABORATOR',
  ) {
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const result = await this.teamModel.updateOne({
          _id: teamId,
          ...this.managementFilter({ id: actorId, role: actorRole }),
          ...(role === 'MEMBER' ? {
            leader: { $ne: userId },
            $expr: this.memberRemovalGuard(userId),
          } : {}),
        }, {
          $pull: { memberships: { user: userId, role } },
          $inc: { projectLeadershipRevision: 1 },
        }, { session });
        if (result.matchedCount === 0) {
          await this.ensureCanManageTeam(teamId, actorId, actorRole);
          const currentTeam = await this.teamModel.findById(teamId).select('leader').session(session);
          if (role === 'MEMBER' && this.toId(currentTeam?.leader) === userId.toLowerCase()) {
            throw new BadRequestException(this.leaderRemovalMessage);
          }
          throw new BadRequestException(this.minimumMembersMessage);
        }
        const leadingProject = await this.projectModel.exists({
          team: teamId,
          $or: [{ leader: userId }, { leader: { $exists: false }, owner: userId }],
        }).session(session);
        if (leadingProject) {
          throw new BadRequestException('Cambia o desasigna al líder de los proyectos vinculados antes de retirar a este integrante.');
        }
      });
    } finally {
      await session.endSession();
    }
  }

  async removeCollaborator(
    teamId: string,
    userId: string,
    actorId: string,
    actorRole: UserRole,
  ) {
    await this.ensureCanManageTeam(teamId, actorId, actorRole);

    await this.removeProjectParticipantFromTeam(teamId, userId, actorId, actorRole, 'COLLABORATOR');
    return { id: teamId, message: 'Collaborator removed successfully' };
  }

  async deleteTeam(
    id: string,
    actorId: string,
    actorRole: UserRole,
  ): Promise<{ id: string; message: string }> {
    await this.ensureCanManageTeam(id, actorId, actorRole);

    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        const deletedTeam = await this.teamModel.findOneAndDelete({
          _id: id,
          ...this.managementFilter({ id: actorId, role: actorRole }),
        }, { session });
        if (!deletedTeam) {
          throw new ConflictException('El equipo cambió; vuelve a cargarlo e inténtalo de nuevo.');
        }
        if (await this.projectModel.exists({ team: id }).session(session)) {
          throw new BadRequestException('Desvincula los proyectos antes de eliminar el equipo.');
        }
      });
    } finally {
      await session.endSession();
    }

    return { id, message: 'Team deleted successfully' };
  }
}
