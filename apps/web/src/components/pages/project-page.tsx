'use client';

import { ActivitiesBoard } from '@/components/activities-board';
import { CardMembers } from '@/components/card-members';
import ErrorCard from '@/components/error-card';
import FilesCard from '@/components/files-card';
import { Header, HeaderAction, HeaderHeading } from '@/components/header';
import LoadingMessage from '@/components/loading-message';
import { PageContent } from '@/components/page-content';
import { ProductsBoard } from '@/components/products-board';
import { ProjectInfo } from '@/components/project-info';
import { ProjectMenu } from '@/components/project-menu';
import { ProjectsBoard } from '@/components/projects-board';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { useActivitiesByEntity } from '@/hooks/activities';
import { useFilesForEntity, useUploadMultipleFiles } from '@/hooks/files';
import { useProjectProducts } from '@/hooks/products';
import { useProject } from '@/hooks/projects';
import { calculateProgress, getBaseUrlBasedOnRole } from '@/lib/utils';
import { EntityType, FilePurpose, ProjectStatus } from '@repo/types';
import { useUserProfile } from 'context/profile-provider';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

const ProjectPage = () => {
  const { user } = useUserProfile();
  const baseUrl = getBaseUrlBasedOnRole(user.role);

  const { projectId } = useParams<{ projectId: string }>();

  // Tanstack
  const {
    data: project,
    isLoading: loadingProject,
    isError,
  } = useProject(projectId);
  const {
    data: products,
    isLoading: loadingProducts,
    isError: errorFetchingProducts,
  } = useProjectProducts(projectId);
  const {
    data: activities,
    isLoading: loadingActivities,
    isError: errorFetchingActivities,
  } = useActivitiesByEntity(projectId);
  const {
    data: savedFiles,
    isLoading: loadingFiles,
    isError: errorFetchingFiles,
  } = useFilesForEntity(projectId);

  // Manage file upload
  const uploadMultipleFiles = useUploadMultipleFiles();
  const [filesToUpload, setFilesToUpload] = useState<File[]>([]);
  const handleUpload = async () => {
    if (filesToUpload.length === 0) return false;

    try {
      await uploadMultipleFiles.mutateAsync({
        files: filesToUpload,
        entityId: projectId,
        entityType: EntityType.PROJECT,
        purpose: FilePurpose.GENERIC,
      });

      setFilesToUpload([]);
      return true;
    } catch {
      return false;
    }
  };

  const isOwner = Boolean(
    user?._id && project &&
      (user._id === project.owner?._id ||
        user._id === (project.leader === undefined ? project.owner?._id : project.leader)),
  );

  const progress = calculateProgress(activities ?? []);
  const statusForActions =
    project?.status === ProjectStatus.PENDING && progress >= 100
      ? ProjectStatus.COMPLETED
      : project?.status;
  const isProjectClosed = project?.status === ProjectStatus.CLOSED;

  return (
    <div className="w-full h-full">
      {loadingProject ? (
        <div className="w-full h-full flex items-center justify-center">
          <LoadingMessage />
        </div>
      ) : isError || !project ? (
        <ErrorCard />
      ) : (
        <div>
          <Header>
            <HeaderHeading>
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink asChild>
                      <Link href={`${baseUrl}/proyectos`}>Proyectos</Link>
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    {loadingProject ? 'Cargando...' : project?.name}
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
            </HeaderHeading>

            {(isOwner || user.role === 'ADMIN') && (
              <HeaderAction>
                <ProjectMenu
                  projectId={projectId}
                  name={project.name}
                  status={statusForActions}
                  validationStatus={project.validationStatus}
                  firstValidatedBy={project.firstValidatedBy}
                  closedBy={project.closedBy}
                />
              </HeaderAction>
            )}
          </Header>

          <PageContent className="items-center">
            {loadingActivities ? (
              <LoadingMessage />
            ) : (
              <ProjectInfo
                project={project}
                progress={progress}
              />
            )}
            <div className="bg-neutral-200 border rounded-2xl w-full gap-6 flex flex-col p-4">
              <ActivitiesBoard
                activities={activities}
                projectId={projectId}
                isProjectClosed={isProjectClosed}
              />
              <ProductsBoard
                products={products}
                projectId={projectId}
                isLoading={loadingProducts}
                isError={errorFetchingProducts}
                isProjectClosed={isProjectClosed}
              />
              <div className="flex flex-col lg:flex-row w-full justify-between gap-4">
                {project.team && <CardMembers team={project.team} redirect />}
                {project.relatedProjects && (
                  <ProjectsBoard projects={project.relatedProjects} />
                )}
                {savedFiles && (
                  <FilesCard
                    savedFiles={savedFiles}
                    filesToUpload={filesToUpload}
                    setFilesToUpload={setFilesToUpload}
                    onUpload={handleUpload}
                    isLoading={loadingFiles}
                    isError={errorFetchingFiles}
                    isUploading={uploadMultipleFiles.isPending}
                    accept=".pdf,.doc,.docx,.xlsx"
                    isProjectClosed={isProjectClosed}
                  />
                )}
              </div>
            </div>
          </PageContent>
        </div>
      )}
    </div>
  );
};
export default ProjectPage;
