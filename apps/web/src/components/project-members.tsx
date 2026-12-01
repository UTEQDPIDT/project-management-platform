'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  IProject,
  ProjectStatus,
  ProjectValidation,
  TeamMembershipStatus,
  UserRole,
} from '@repo/types';
import { useUserProfile } from 'context/profile-provider';
import { updateIndividualParticipant, updateProjectMember } from '@/services/projects.service';
import { useGetTeamPickerUsers } from '@/hooks/user';
import { Button } from './ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useState } from 'react';
import { Checkbox } from './ui/checkbox';
import { toast } from 'sonner';
import axios from 'axios';

export function ProjectMembers({ project }: { project: IProject }) {
  const { user } = useUserProfile();
  const queryClient = useQueryClient();
  const [selectedUserId, setSelectedUserId] = useState('');
  const canManage =
    user.role === UserRole.ADMIN || user._id === project.owner?._id;
  const { data: users = [], isLoading: loadingUsers, isError: usersError } =
    useGetTeamPickerUsers(canManage && !project.team);
  const locked =
    project.status === ProjectStatus.CLOSED ||
    project.validationStatus === ProjectValidation.FINAL_VALIDATION;
  const mutation = useMutation({
    mutationFn: ({
      membershipId,
      selected,
    }: {
      membershipId: string;
      selected: boolean;
    }) => updateProjectMember(project._id, membershipId, selected),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['project', project._id] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['projects-by-team'] }),
        queryClient.invalidateQueries({ queryKey: ['projects-by-owner'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-projects'] }),
      ]);
      toast.success('Participantes actualizados');
    },
    onError: (error) => {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      toast.error('No se pudieron actualizar los participantes', {
        description: typeof message === 'string' ? message : undefined,
      });
      void queryClient.invalidateQueries({
        queryKey: ['project', project._id],
      });
    },
  });

  const individualMutation = useMutation({
    mutationFn: ({ userId, selected }: { userId: string; selected: boolean }) =>
      updateIndividualParticipant(project._id, userId, selected),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['project', project._id] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['projects-by-owner'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-projects'] }),
      ]);
      setSelectedUserId('');
      toast.success('Participantes actualizados');
    },
    onError: (error) => {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      toast.error('No se pudieron actualizar los participantes', {
        description: typeof message === 'string' ? message : undefined,
      });
      void queryClient.invalidateQueries({ queryKey: ['project', project._id] });
    },
  });

  if (!canManage) return null;

  if (!project.team) {
    const participants = project.individualParticipants ?? [];
    const existing = new Set([project.owner?._id, ...participants.map((participant) => participant._id)]);
    const available = users.filter((candidate: { _id: string }) => !existing.has(candidate._id));
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Agrega participantes individuales; tendrán acceso al proyecto y contarán en las métricas.
        </p>
        <p className="text-sm">{project.owner?.givenName} {project.owner?.familyName} (creador del proyecto)</p>
        {participants.map((participant) => (
          <div key={participant._id} className="flex items-center justify-between gap-2">
            <span className="text-sm">{participant.givenName} {participant.familyName}</span>
            <Button type="button" variant="ghost" size="sm" disabled={locked || individualMutation.isPending}
              onClick={() => individualMutation.mutate({ userId: participant._id, selected: false })}>
              Quitar
            </Button>
          </div>
        ))}
        {locked ? (
          <p className="text-sm text-muted-foreground">Los participantes no se pueden modificar mientras el proyecto esté cerrado.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Select value={selectedUserId} onValueChange={setSelectedUserId} disabled={loadingUsers || individualMutation.isPending}>
              <SelectTrigger aria-label="Seleccionar participante" className="min-w-52">
                <SelectValue placeholder="Selecciona un usuario" />
              </SelectTrigger>
              <SelectContent>
                {available.map((candidate: { _id: string; givenName: string; familyName: string; email: string }) => (
                  <SelectItem key={candidate._id} value={candidate._id}>
                    {candidate.givenName} {candidate.familyName} ({candidate.email})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" disabled={!selectedUserId || individualMutation.isPending}
              onClick={() => individualMutation.mutate({ userId: selectedUserId, selected: true })}>
              Agregar
            </Button>
            {usersError && <p role="alert" className="text-sm text-destructive">No se pudieron cargar los usuarios.</p>}
          </div>
        )}
      </div>
    );
  }

  const members = (project.team.memberships ?? []).filter(
    (membership) =>
      membership.user &&
      (membership.status === undefined ||
        membership.status?.trim().toUpperCase() ===
          TeamMembershipStatus.ACTIVE),
  );
  const excluded = new Set(project.excludedTeamMemberships ?? []);
  const isOwnerMembership = (membership: (typeof members)[number]) =>
    membership.user._id === project.owner?._id;
  const selectedCount = members.filter(
    (membership) => isOwnerMembership(membership) || !excluded.has(membership._id),
  ).length;

  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        Selecciona los integrantes con acceso al proyecto y que cuentan en las
        métricas. El creador permanece seleccionado si pertenece al equipo.
        Debe permanecer al menos un integrante seleccionado.
      </p>
      {locked && (
        <p className="text-sm text-muted-foreground">
          Los participantes no se pueden modificar mientras el proyecto esté
          cerrado.
        </p>
      )}
      {!locked && members.length > 0 && selectedCount === 0 && (
        <p className="text-sm text-destructive">
          Selecciona al menos un integrante para el proyecto.
        </p>
      )}
      {members.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay integrantes activos.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {members.map((membership) => (
            <label key={membership._id} className="flex items-center gap-2">
              <Checkbox
                checked={isOwnerMembership(membership) || !excluded.has(membership._id)}
                disabled={locked || mutation.isPending || isOwnerMembership(membership)}
                onCheckedChange={(checked) => {
                  if (checked === false && selectedCount <= 1) {
                    toast.error(
                      'Debe haber al menos un integrante seleccionado en el proyecto.',
                    );
                    return;
                  }
                  mutation.mutate({
                    membershipId: membership._id,
                    selected: checked === true,
                  });
                }}
              />
              <span>
                {membership.user.givenName} {membership.user.familyName}
                {isOwnerMembership(membership) && ' (creador del proyecto)'}
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
