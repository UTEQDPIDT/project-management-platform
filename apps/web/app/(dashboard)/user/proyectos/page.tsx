'use client';

import {
  Header,
  HeaderAction,
  HeaderDescription,
  HeaderHeading,
  HeaderTitle,
} from '@/components/header';
import { PageContent } from '@/components/page-content';
import { Button } from '@/components/ui/button';
import { Folder, Plus } from 'lucide-react';
import Link from 'next/link';
import { useAllProjects } from '@/hooks/projects';
import LoadingMessage from '@/components/loading-message';
import { IProject } from '@repo/types';
import { ProjectCard } from '@/components/project-card';
import { useUserProfile } from 'context/profile-provider';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import ErrorCard from '@/components/error-card';

const Page = () => {
  const { user } = useUserProfile();
  const {
    data: projects = [],
    isLoading: loadingProjects,
    isError,
  } = useAllProjects();
  const ownedProjects = projects.filter((project) => project.owner?._id === user._id);
  const participatingProjects = projects.filter((project) => project.owner?._id !== user._id);

  return (
    <div>
      <Header>
        <HeaderHeading>
          <HeaderTitle>Proyectos</HeaderTitle>
          <HeaderDescription>
            Administra y dale seguimiento a tus proyectos.
          </HeaderDescription>
        </HeaderHeading>

        <HeaderAction className="w-full sm:w-auto mt-4 sm:mt-0">
          <Button asChild className="w-full sm:w-auto">
            <Link href={'/user/proyectos/crear'} className="flex items-center justify-center gap-2">
              <Plus /> Nuevo Proyecto
            </Link>
          </Button>
        </HeaderAction>
      </Header>
      <PageContent>
        {loadingProjects ? (
          <LoadingMessage message="Cargando Proyectos" />
        ) : isError ? (
          <ErrorCard />
        ) : (
          <>
            <section className="w-full space-y-4" aria-labelledby="owned-projects">
              <h2 id="owned-projects" className="text-xl font-semibold">Mis proyectos</h2>
              {ownedProjects.length > 0 ? (
                <ProjectGrid projects={ownedProjects} />
              ) : (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><Folder /></EmptyMedia>
                    <EmptyTitle>No tienes proyectos propios</EmptyTitle>
                    <EmptyDescription>Inicia creando tu primer proyecto.</EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/user/proyectos/crear"><Plus /> Nuevo Proyecto</Link>
                    </Button>
                  </EmptyContent>
                </Empty>
              )}
            </section>
            <section className="w-full space-y-4" aria-labelledby="participating-projects">
              <h2 id="participating-projects" className="text-xl font-semibold">Proyectos en los que participo</h2>
              {participatingProjects.length > 0 ? (
                <ProjectGrid projects={participatingProjects} />
              ) : (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><Folder /></EmptyMedia>
                    <EmptyTitle>No participas en otros proyectos</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              )}
            </section>
          </>
        )}
      </PageContent>
    </div>
  );
};

function ProjectGrid({ projects }: { projects: IProject[] }) {
  return (
    <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
      {projects.map((project) => (
        <ProjectCard key={project._id} project={project} />
      ))}
    </div>
  );
}

export default Page;
