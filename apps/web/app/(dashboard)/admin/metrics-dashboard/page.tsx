'use client';

import {
  Header,
  HeaderDescription,
  HeaderHeading,
  HeaderTitle,
} from '@/components/header';
import { PageContent } from '@/components/page-content';
import { ChartArea } from '@/components/charts/chart-area';
import { DashboardEventsTable } from '@/components/charts/dashboard-events-table';
import { ChartRadial } from '@/components/charts/chart-radial';
import { ChartRadialStacked } from '@/components/charts/chart-radial-stacked';
import { ChartBarMultiple } from '@/components/charts/chart-bar-multiple';
import { DashboardProjectsTable } from '@/components/charts/dashboard-projects-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { api } from '@/lib/axios';
import { useEventsDashboard } from '@/hooks/dashboard/use-events-dashboard';
import { useProjectsDashboard } from '@/hooks/dashboard/use-projects-dashboard';
import {
  DASHBOARD_PERIOD_MONTH_LABELS,
  DASHBOARD_PERIOD_OPTIONS,
} from '@/constants/dashboard-period.const';
import { DashboardPeriod } from '@repo/types';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQueries, useQuery } from '@tanstack/react-query';
import { getProjectsDashboard } from '@/services/projects.service';
import React from 'react';

type DashboardView = 'events' | 'projects' | 'certifications';

type CertificationsDashboardResponse = {
  period: DashboardPeriod;
  year: number;
  kpis: { totalCertifications: number; totalAdvisors: number };
  academies: { name: string; count: number }[];
};

const METRICS_DASHBOARD_VIEW_KEY = 'metrics-dashboard-view';
const METRICS_DASHBOARD_PERIOD_KEY = 'metrics-dashboard-period';
const METRICS_DASHBOARD_YEAR_KEY = 'metrics-dashboard-year';

const Page = () => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentYear = new Date().getFullYear();
  const yearOptions = React.useMemo(
    () => Array.from({ length: 5 }, (_, index) => String(currentYear - 1 + index)),
    [currentYear],
  );

  const viewFromQuery = searchParams.get('view');
  const view =
    viewFromQuery === 'events' || viewFromQuery === 'projects' || viewFromQuery === 'certifications'
      ? viewFromQuery
      : 'events';

  const periodFromQuery = searchParams.get('period');
  const period = DASHBOARD_PERIOD_OPTIONS.includes(periodFromQuery as DashboardPeriod)
    ? (periodFromQuery as DashboardPeriod)
    : DashboardPeriod.C1;

  const yearFromQuery = searchParams.get('year');
  const year = yearFromQuery && yearOptions.includes(yearFromQuery)
    ? yearFromQuery
    : String(currentYear);

  const selectedYear = Number(year);

  const updateDashboardParams = React.useCallback(
    (nextView?: DashboardView, nextPeriod?: DashboardPeriod, nextYear?: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (nextView) params.set('view', nextView);
      if (nextPeriod) params.set('period', nextPeriod);
      if (nextYear) params.set('year', nextYear);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  React.useEffect(() => {
    if (typeof window === 'undefined') return;

    const hasViewParam = searchParams.has('view');
    const hasPeriodParam = searchParams.has('period');
    const hasYearParam = searchParams.has('year');

    const storedView = localStorage.getItem(METRICS_DASHBOARD_VIEW_KEY) as DashboardView | null;
    const storedPeriod = localStorage.getItem(METRICS_DASHBOARD_PERIOD_KEY);
    const storedYear = localStorage.getItem(METRICS_DASHBOARD_YEAR_KEY);

    const fallbackView =
      storedView === 'events' || storedView === 'projects' || storedView === 'certifications'
        ? storedView
        : view;
    const fallbackPeriod = DASHBOARD_PERIOD_OPTIONS.includes(storedPeriod as DashboardPeriod)
      ? (storedPeriod as DashboardPeriod)
      : period;
    const fallbackYear = storedYear && yearOptions.includes(storedYear)
      ? storedYear
      : year;

    if (!hasViewParam || !hasPeriodParam || !hasYearParam) {
      const params = new URLSearchParams(searchParams.toString());
      if (!hasViewParam) params.set('view', fallbackView);
      if (!hasPeriodParam) params.set('period', fallbackPeriod);
      if (!hasYearParam) params.set('year', fallbackYear);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
      return;
    }

    localStorage.setItem(METRICS_DASHBOARD_VIEW_KEY, view);
    localStorage.setItem(METRICS_DASHBOARD_PERIOD_KEY, period);
    localStorage.setItem(METRICS_DASHBOARD_YEAR_KEY, year);
  }, [pathname, view, period, router, searchParams, year, yearOptions]);

  const { data: eventsData, isLoading: eventsLoading, isError: eventsError } = useEventsDashboard(
    period,
    Number.isInteger(selectedYear) ? selectedYear : currentYear,
  );

  const { data: projectsData, isLoading: projectsLoading, isError: projectsError } = useProjectsDashboard(
    period,
    Number.isInteger(selectedYear) ? selectedYear : currentYear,
  );

  const {
    data: certificationsData,
    isLoading: certificationsLoading,
    isError: certificationsError,
    refetch: refetchCertifications,
  } = useQuery({
    queryKey: ['dashboard-certifications', period, selectedYear],
    queryFn: async () =>
      (await api.get<CertificationsDashboardResponse>('/dashboard/certifications', {
        params: { period, year: selectedYear },
      })).data,
    enabled: view === 'certifications',
  });

  const periodQueries = useQueries({
    queries: DASHBOARD_PERIOD_OPTIONS.map((periodOption) => ({
      queryKey: ['dashboard-projects', periodOption, Number.isInteger(selectedYear) ? selectedYear : currentYear],
      queryFn: () => getProjectsDashboard(periodOption, Number.isInteger(selectedYear) ? selectedYear : currentYear),
    })),
  });

  const chartBarData = React.useMemo(
    () =>
      DASHBOARD_PERIOD_OPTIONS.map((periodOption, index) => {
        const periodData = periodQueries[index]?.data;

        return {
          period: periodOption,
          students: periodData?.kpis.studentsInProjects ?? 0,
          teachers: periodData?.kpis.teachersInProjects ?? 0,
        };
      }),
    [periodQueries],
  );

  const isChartBarLoading = periodQueries.some((query) => query.isLoading);

  const isLoading = view === 'events' ? eventsLoading : view === 'projects' ? projectsLoading : certificationsLoading;
  const isError = view === 'events' ? eventsError : view === 'projects' ? projectsError : certificationsError;

  return (
    <div>
      <Header>
        <div className="flex w-full flex-col items-start justify-between gap-3 sm:flex-row">
          <HeaderHeading>
            <HeaderTitle>Métricas</HeaderTitle>
            <HeaderDescription>
              Consulta las métricas de eventos, proyectos y certificaciones.
            </HeaderDescription>
          </HeaderHeading>
          <ButtonGroup className="border border-zinc-300">
            <Button
              variant={view === 'events' ? 'default' : 'outline'}
              onClick={() => {
                updateDashboardParams('events', period, year);
              }}
              size="sm"
            >
              Eventos
            </Button>
            <Button
              variant={view === 'projects' ? 'default' : 'outline'}
              onClick={() => {
                updateDashboardParams('projects', period, year);
              }}
              size="sm"
            >
              Proyectos
            </Button>
            <Button
              variant={view === 'certifications' ? 'default' : 'outline'}
              onClick={() =>
                updateDashboardParams('certifications', period, year)
              }
              size="sm"
            >
              Certificaciones
            </Button>
          </ButtonGroup>
        </div>
      </Header>
      <PageContent className="">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center md:justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Periodo -</span>
            <Select
              value={period}
              onValueChange={(value: DashboardPeriod) =>
                updateDashboardParams(view, value, year)
              }
            >
              <SelectTrigger className="w-28 border-zinc-500">
                <SelectValue placeholder="Periodo" />
              </SelectTrigger>
              <SelectContent>
                {DASHBOARD_PERIOD_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Año -</span>
            <Select
              value={year}
              onValueChange={(value) => updateDashboardParams(view, period, value)}
            >
              <SelectTrigger className="w-32 border-zinc-500">
                <SelectValue placeholder="Año" />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {isLoading ? <p>Cargando métricas...</p> : null}

        {isError ? (
          <div role="alert" className="space-y-2">
            <p className="text-destructive">No se pudieron cargar las métricas.</p>
            {view === 'certifications' && (
              <Button variant="outline" onClick={() => refetchCertifications()}>
                Reintentar
              </Button>
            )}
          </div>
        ) : null}

        {!isLoading && !isError && view === 'certifications' && certificationsData ? (
          <div className="flex w-full flex-col gap-4 p-3 sm:p-4 lg:flex-row lg:items-stretch">
            <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:w-2/5 lg:grid-cols-1 xl:grid-cols-2">
              <ChartRadial
                title="Total certificaciones"
                description={`Cuatrimestre: ${DASHBOARD_PERIOD_MONTH_LABELS[certificationsData.period]}`}
                value={certificationsData.kpis.totalCertifications}
                label="Certificaciones"
                color="#242D55"
              />
              <ChartRadial
                title="Total asesores"
                description="Maestros distintos"
                value={certificationsData.kpis.totalAdvisors}
                label="Asesores"
                color="#1F6E8C"
              />
            </div>
            <Card className="w-full border-black lg:w-3/5">
              <CardHeader>
                <CardTitle>Certificaciones por academia</CardTitle>
                <CardDescription>{DASHBOARD_PERIOD_MONTH_LABELS[certificationsData.period]} · {certificationsData.year}</CardDescription>
              </CardHeader>
              <CardContent>
                {certificationsData.academies.length ? (
                  <ul className="space-y-4">
                    {certificationsData.academies.map((academy) => (
                      <li key={academy.name} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 break-words">{academy.name}</span>
                          <span className="shrink-0 font-medium tabular-nums">{academy.count.toLocaleString()}</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-sm bg-muted" aria-hidden="true">
                          <div className="h-full bg-[#1F6E8C]" style={{ width: `${(academy.count / certificationsData.kpis.totalCertifications) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted-foreground">No hay certificaciones en este periodo.</p>}
              </CardContent>
            </Card>
          </div>
        ) : null}

        {!isLoading && !isError && view === 'events' && eventsData ? (
          <div className="w-full">
            <div className="flex flex-col gap-4 sm:p-4 md:gap-4 md:p-2 lg:flex-row lg:items-stretch">
              <div className="w-full lg:w-1/3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-1 xl:grid-cols-2">
                  <ChartRadial
                    title="Total Eventos"
                    description={`Cuatrimestre: ${DASHBOARD_PERIOD_MONTH_LABELS[eventsData.period]}`}
                    value={eventsData.kpis.totalEvents}
                    label="Eventos"
                    color="#242D55"
                  />
                  <ChartRadial
                    title="Total Participantes"
                    description="Asistencia total"
                    value={eventsData.kpis.totalParticipants}
                    label="Participantes"
                    color="#242D55"
                  />
                </div>
                <div className="mt-3 md:mt-4">
                  <ChartRadialStacked
                    title="Distribucion por sexo"
                    description="Asistencia reportada en eventos"
                    men={eventsData.sexBreakdown.men}
                    women={eventsData.sexBreakdown.women}
                  />
                </div>
              </div>
              <div className="w-full lg:flex lg:w-2/3">
                <div className="w-full h-full">
                  <ChartArea
                    title="Tendencia Mensual"
                    description={`Periodo: ${new Date(eventsData.dateRange.startDate).toLocaleDateString()} - ${new Date(eventsData.dateRange.endDate).toLocaleDateString()}`}
                    data={eventsData.trend}
                    metric="participants"
                    cumulative={true}
                    className="h-full"
                  />
                </div>
              </div>
            </div>
            <div className="w-full md:p-2 lg:w-full lg:p-4 xl:p-4">
              <DashboardEventsTable dateRange={eventsData.dateRange} />
            </div>
          </div>
        ) : null}

        {!isLoading && !isError && view === 'projects' && projectsData ? (
          <div className="w-full">
            <div className="flex flex-col gap-4 p-3 sm:p-4 md:gap-5 md:p-5 lg:flex-row lg:items-stretch lg:gap-6 lg:p-6 xl:gap-6 xl:p-6">
              <div className="w-full lg:w-2/5 xl:w-5/12">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-1 lg:gap-4 xl:grid-cols-1 xl:gap-4 2xl:grid-cols-2">
                  <ChartRadial
                    title="Total Proyectos"
                    description={`Cuatrimestre: ${DASHBOARD_PERIOD_MONTH_LABELS[projectsData.period]}`}
                    value={projectsData.kpis.totalProjects}
                    label="Proyectos"
                    color="#242D55"
                  />
                  <ChartRadial
                    title="Estudiantes en proyectos"
                    description="Participacion estudiantil"
                    value={projectsData.kpis.studentsInProjects}
                    label="Estudiantes"
                    color="#DBA936"
                  />
                  <ChartRadial
                    title="Maestros en proyectos"
                    description="Participacion docente"
                    value={projectsData.kpis.teachersInProjects}
                    label="Maestros"
                    color="#1F6E8C"
                  />
                </div>
              </div>

              <div className="w-full lg:flex lg:w-3/5 lg:items-center xl:w-7/12">
                <ChartBarMultiple
                  data={chartBarData}
                  year={Number.isInteger(selectedYear) ? selectedYear : currentYear}
                  isLoading={isChartBarLoading}
                />
              </div>
            </div>

            <div className="p-2 md:p-4 lg:p-6 xl:p-6 lg:w-full">
              <DashboardProjectsTable dateRange={projectsData.dateRange} />
            </div>
          </div>
        ) : null}
      </PageContent>
    </div>
  );
};

export default Page;
