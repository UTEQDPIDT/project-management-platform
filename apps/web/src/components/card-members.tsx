import { useRemoveMember } from '@/hooks/team';
import {
  ITeam,
  ITeamMembership,
  TeamMembershipRole,
  TeamMembershipStatus,
  UserRole,
} from '@repo/types';
import { ArrowUpRight, Ellipsis, UserCheck, UserMinus, Users } from 'lucide-react';
import Link from 'next/link';
import IconSquare from './icon-square';
import { ProfileInfo } from './profile-info';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { useUserProfile } from 'context/profile-provider';
import { getBaseUrlBasedOnRole, getTeamLeaderMembership } from '@/lib/utils';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateTeamLeader } from '@/services/teams.service';
import axios from 'axios';

export function CardMembers({
  team,
  redirect = false,
}: {
  team: ITeam;
  redirect?: boolean;
}) {
  const removeMember = useRemoveMember();
  const queryClient = useQueryClient();
  const updateLeader = useMutation({
    mutationFn: (userId: string) => updateTeamLeader(team._id, userId),
    onSuccess: async () => {
      await Promise.all(
        ['team', 'teams', 'teams-by-user', 'project', 'projects', 'projects-by-team', 'projects-by-owner']
          .map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      toast.success('Líder del equipo actualizado');
    },
    onError: (error) => {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      toast.error(typeof message === 'string' ? message : 'No se pudo actualizar el líder del equipo');
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['team', team._id] }),
        queryClient.invalidateQueries({ queryKey: ['project'] }),
      ]);
    },
  });

  const { user } = useUserProfile();
  const baseUrl = getBaseUrlBasedOnRole(user.role);

  const owner = team.memberships.find(
    (m: ITeamMembership) => m.role === TeamMembershipRole.OWNER,
  );
  const leader = getTeamLeaderMembership(team);
  const canManage = user.role === UserRole.ADMIN || user._id === owner?.user?._id;

  const members = useMemo(() => {
    return team.memberships.filter(
      (m: ITeamMembership) =>
        (m.role === TeamMembershipRole.MEMBER || m.role === TeamMembershipRole.OWNER) &&
        (m.status == null || m.status.trim().toUpperCase() === TeamMembershipStatus.ACTIVE) &&
        m.user?._id !== leader?.user?._id,
    );
  }, [team.memberships, leader?.user?._id]);

  const removeTeamMember = (memberId: string) => {
    const remaining = new Set(
      team.memberships
        .filter(
          (membership) =>
            (membership.role === TeamMembershipRole.OWNER ||
              membership.role === TeamMembershipRole.MEMBER) &&
            (membership.status === TeamMembershipStatus.ACTIVE ||
              membership.status == null) &&
            !(membership.role === TeamMembershipRole.MEMBER &&
              membership.user?._id === memberId),
        )
        .map((membership) => membership.user?._id)
        .filter(Boolean),
    );
    if (remaining.size < 3) {
      toast.error('El equipo debe tener al menos 3 integrantes activos, incluido el líder.');
      return;
    }
    removeMember.mutate({ teamId: team._id, userId: memberId });
  };

  return (
    <Card className="w-full min-w-0 lg:max-w-96 border-neutral-400">
      <CardHeader className="flex justify-between gap-2">
        <div className="flex gap-3 items-center min-w-0">
          <IconSquare color="blue">
            <Users />
          </IconSquare>

          <CardTitle className="line-clamp-1 min-w-0">
            {team.teamName ? team.teamName : 'Integrantes del Equipo'}
          </CardTitle>
        </div>

        {redirect && (
          <Button variant="ghost" aria-label="Visitar equipo">
            <Link
              className="flex items-center"
              href={`${baseUrl}/equipos/${team._id}`}
            >
              Visitar
              <ArrowUpRight />
            </Link>
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <span className="text-muted-foreground text-sm">Líder del Equipo</span>
        {leader?.user ? (
          <ProfileInfo
            size="sm"
            givenName={leader.user.givenName}
            familyName={leader.user.familyName}
            email={leader.user.email}
            avatarUrl={leader.user.avatarUrl}
          />
        ) : (
          <span className="text-muted-foreground text-xs">No se encontró al líder del equipo.</span>
        )}
        <span className="text-muted-foreground text-sm">Miembros</span>
        {members.length > 0 ? (
          members?.map((m: ITeamMembership) => (
            <div key={m.user._id} className="flex justify-between group">
              <ProfileInfo
                size="sm"
                givenName={m.user.givenName}
                familyName={m.user.familyName}
                email={m.user.email}
                avatarUrl={m.user.avatarUrl}
              />

              {canManage && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="opacity-100"
                      aria-label={`Acciones de ${m.user.givenName} ${m.user.familyName}`}
                    >
                      <Ellipsis />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem disabled={updateLeader.isPending} onClick={() => updateLeader.mutate(m.user._id)}>
                      <UserCheck /> Hacer líder del equipo
                    </DropdownMenuItem>
                    {m.role !== TeamMembershipRole.OWNER && (
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={removeMember.isPending || updateLeader.isPending}
                        onClick={() => removeTeamMember(m.user._id)}
                      >
                        <UserMinus /> Expulsar
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          ))
        ) : (
          <span className="text-muted-foreground text-xs">No hay miembros</span>
        )}
      </CardContent>
    </Card>
  );
}
