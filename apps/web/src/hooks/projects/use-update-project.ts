import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateProject } from '@/services/projects.service';
import { toast } from 'sonner';
import axios from 'axios';

export function useUpdateProject() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      projectId,
      projectData,
    }: {
      projectId: string;
      projectData: any;
    }) => updateProject(projectId, projectData),
    onSuccess: (_, { projectId }) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success('El proyecto ha sido actualizado');
    },
    onError: (error) => {
      const message = axios.isAxiosError<{ message?: string }>(error)
        ? error.response?.data?.message
        : undefined;
      toast.error('No se actualizó el proyecto', {
        description: typeof message === 'string' ? message : undefined,
      });
    },
  });
}
