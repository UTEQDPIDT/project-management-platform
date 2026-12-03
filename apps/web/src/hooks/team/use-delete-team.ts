import { useMutation, useQueryClient } from '@tanstack/react-query';
import { deleteTeam } from '@/services/teams.service';
import { toast } from 'sonner';
import axios from 'axios';

export function useDeleteTeam() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteTeam,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      toast.success('El equipo ha sido eliminado');
    },
    onError: (error) => {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      toast.error('El equipo no ha sido eliminado', {
        description: typeof message === 'string' ? message : undefined,
      });
    },
  });
}
