import { UserRole } from '@repo/types';

type TeamMembershipLike = {
  _id?: unknown;
  user?: unknown;
  status?: string | null;
};

type TeamLike = {
  memberships?: TeamMembershipLike[];
};

type ProjectCollaborationLike = {
  owner?: unknown;
  team?: TeamLike | null;
  excludedTeamMemberships?: unknown[];
  individualParticipants?: unknown[];
};

type ToId = (value: unknown) => string | null;

export function hasProjectCollaborationAccess(
  project: ProjectCollaborationLike,
  actorId: string,
  actorRole: UserRole,
  toId: ToId,
): boolean {
  if (actorRole === UserRole.ADMIN) {
    return true;
  }

  const ownerId = toId(project.owner);

  if (ownerId === actorId) {
    return true;
  }

  if (!project.team && (project.individualParticipants ?? []).some((user) => toId(user) === actorId)) {
    return true;
  }

  const isActiveStatus = (status: string | null | undefined) =>
    status == null ||
    (typeof status === 'string' && status.trim().toUpperCase() === 'ACTIVE');

  return (project.team?.memberships ?? []).some(
    (membership) =>
      isActiveStatus(membership.status) &&
      toId(membership.user) === actorId &&
      !(project.excludedTeamMemberships ?? []).some(
        (id) => toId(id) === toId(membership._id),
      ),
  );
}