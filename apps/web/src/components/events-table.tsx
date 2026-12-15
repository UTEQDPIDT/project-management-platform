'use client';

import { useDeleteEvent, useGetAllEvents, useFirstValidationEvent, useCancelFirstValidationEvent, useCloseEvent, useReopenEvent } from '@/hooks/events';
import { EventScope, EventType, FilePurpose, IEvent, IFile, ProjectValidation } from '@repo/types';
import { ColumnDef } from '@tanstack/react-table';
import {
  DataTable,
  DATE_SORT_FIELDS,
  facetedFilter,
  type FacetedFilterConfig,
} from './ui/data-table';
import LoadingMessage from './loading-message';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Button } from './ui/button';
import {
  Copy,
  DoorOpen,
  ExternalLink,
  Lock,
  MoreHorizontal,
  Pencil,
  Trash,
  Pin,
  XCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import { Badge } from './ui/badge';
import Link from 'next/link';
import AvatarRow from './avatar-row';
import { ProfileInfo } from './profile-info';
import CopyButton from './ui/copy';
import { useFilesForEntity } from '@/hooks/files';
import FileButton from './file-button';
import { copyValue } from '@/lib/utils';
import React from 'react';
import { getProjectValidationBadge, getVisibilityBadge } from '@/lib/badge-mappings';
import { useUserProfile } from 'context/profile-provider';

const EventFileButton = ({
  eventId,
  filePurpose,
}: {
  eventId: string;
  filePurpose: FilePurpose;
}) => {
  const { data: files = [], isLoading } = useFilesForEntity(eventId);

  const file = files.find((file: IFile) => file.purpose === filePurpose);

  return (
    <div>
      {isLoading ? (
        <LoadingMessage />
      ) : file ? (
        <FileButton canDelete file={file} className="max-w-72" />
      ) : (
        <span className="text-sm text-muted-foreground">Vacío</span>
      )}
    </div>
  );
};

const EventActions = (event: IEvent) => {
  const deleteEvent = useDeleteEvent();
  const firstValidation = useFirstValidationEvent();
  const cancelFirstValidation = useCancelFirstValidationEvent();
  const closeEvent = useCloseEvent();
  const reopenEvent = useReopenEvent();
  const { user } = useUserProfile();
  const isClosed = event.validationStatus === ProjectValidation.FINAL_VALIDATION;
  const closedById =
    typeof event.closedBy === 'string' ? event.closedBy : event.closedBy?._id;
  const hasFirstValidation =
    event.validationStatus === ProjectValidation.FIRST_VALIDATION ||
    event.validationStatus === ProjectValidation.FINAL_VALIDATION ||
    Boolean(event.firstValidatedBy);
  const canFirstValidate = Boolean(
    !isClosed && !hasFirstValidation && user?.canValidateElements,
  );
  const canCancelFirstValidation = Boolean(
    !isClosed &&
      event.validationStatus === ProjectValidation.FIRST_VALIDATION &&
      hasFirstValidation &&
      user?.canValidateElements,
  );
  const canClose = Boolean(
    !isClosed &&
      event.validationStatus === ProjectValidation.FIRST_VALIDATION &&
      hasFirstValidation &&
      user?.canCloseElements,
  );
  const canReopen = Boolean(
    isClosed &&
      user?.canCloseElements &&
      closedById &&
      closedById === user?._id,
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild >
        <Button variant="ghost" size="icon-sm">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href={`/admin/eventos/${event._id}`}>
            <ExternalLink /> Visitar evento
          </Link>
        </DropdownMenuItem>
        {!isClosed && (
          <DropdownMenuItem asChild>
            <Link href={`/admin/eventos/${event._id}/editar`}>
              <Pencil /> Editar evento
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => copyValue(event._id)}>
          <div className="flex items-center gap-2 w-full cursor-pointer">
            <Copy className="size-4" /> Copiar ID
          </div>
        </DropdownMenuItem>

        {canFirstValidate && (
          <DropdownMenuItem onClick={() => firstValidation.mutate(event._id)}>
            <><Pin /> Aprobar</>
          </DropdownMenuItem>
        )}
        {canCancelFirstValidation && (
          <DropdownMenuItem onClick={() => cancelFirstValidation.mutate(event._id)}>
            <><XCircle /> Cancelar aprobación</>
          </DropdownMenuItem>
        )}
        {canClose && (
          <DropdownMenuItem onClick={() => closeEvent.mutate(event._id)}>
            <><Lock /> Validación final</>
          </DropdownMenuItem>
        )}
        {canReopen && (
          <DropdownMenuItem onClick={() => reopenEvent.mutate(event._id)}>
            <><DoorOpen /> Reabrir evento</>
          </DropdownMenuItem>
        )}

        {!isClosed && <DropdownMenuSeparator />}
        {!isClosed && <DropdownMenuItem asChild className="hover:text-destructive-foreground">
          <Dialog>
            <DialogTrigger className="has-[>svg]:px-2 [&_svg]:text-muted-foreground hover:[&_svg]:text-destructive-foreground px-0 border-transparent w-full h-8 justify-start hover:text-destructive-foreground font-normal">
              <Trash />
              Eliminar evento
            </DialogTrigger>
            <DialogContent>
              <Badge variant="destructive">Eliminando</Badge>
              <DialogTitle>{event.name}</DialogTitle>
              <DialogDescription>
                ¿Seguro deseas eliminar el evento? Esta es una operación irreversible.
              </DialogDescription>
              <div className="flex gap-2">
                <DialogClose asChild>
                  <Button variant="outline">Cancelar</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button
                    onClick={() => deleteEvent.mutate(event._id)}
                    variant="destructive"
                  >
                    Eliminar
                  </Button>
                </DialogClose>
              </div>
            </DialogContent>
          </Dialog>
        </DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const columns: ColumnDef<IEvent>[] = [
  {
    accessorKey: 'name',
    header: 'Nombre',
    cell: ({ row }) => {
      const { name } = row.original;

      return (
        <div className="flex gap-1 items-center justify-start group">
          <div className="max-w-40 sm:max-w-65 truncate">
            <span>{name}</span>
          </div>
          <CopyButton
            valueToCopy={name}
            className="group-hover:opacity-100 opacity-0 hidden sm:flex"
          />
        </div>
      );
    },
  },
  {
    id: 'actions',
    header: 'Acciones',
    cell: ({ row }) => {
      const event = row.original;
      return <EventActions {...event} />;
    },
  },
  {
    accessorKey: 'isPrivate',
    header: 'Acceso',
    meta: { className: 'whitespace-nowrap' }, // Siempre visible, pero evitamos que rompa línea
    cell: ({ row }) => {
      const event = row.original;
      const visibilityBadge = getVisibilityBadge(event.isPrivate);

      return (
        <div>
          <Badge variant={visibilityBadge.variant}>{visibilityBadge.label}</Badge>
        </div>
      );
    },
  },
  {
    accessorKey: 'eventScope',
    header: 'Alcance',
    filterFn: facetedFilter,
    meta: { className: 'hidden md:table-cell' },
  },
  {
    accessorKey: 'eventType',
    header: 'Tipo',
    cell: ({ row }) => row.original.eventType ?? 'Sin clasificar',
    filterFn: facetedFilter,
    meta: { className: 'hidden md:table-cell' }, // Visible desde tablets pequeñas (md)
  },
  {
    accessorKey: 'validationStatus',
    header: 'Validación',
    cell: ({ row }) => {
      const badge = getProjectValidationBadge(row.original.validationStatus);
      return <Badge variant={badge.variant}>{badge.label}</Badge>;
    },
  },
  {
    accessorKey: 'organization',
    header: 'Organización',
    meta: { className: 'hidden md:table-cell' }, // Visible desde tablets verticales (md)
  },
  {
    id: 'fechas',
    header: 'Fechas',
    meta: { className: 'hidden md:table-cell' },
    cell: ({ row }) => {
      const event = row.original;
      const start = new Date(event.startDate);

      if (event.endDate) {
        const end = new Date(event.endDate);
        return (
          <div className="whitespace-nowrap">
            {format(start, "d 'de' MMMM 'al' ", { locale: es })}
            {format(end, "d 'de' MMMM 'del' yyyy", { locale: es })}
          </div>
        );
      }

      return (
        <div className="whitespace-nowrap">
          {format(start, "d',' MMM 'del' yyyy", { locale: es })}
        </div>
      );
    },
  },
  {
    id: 'period',
    accessorFn: (event) => {
      const periodDate = event.endDate ?? event.startDate;
      const timestamp = periodDate ? new Date(periodDate).getTime() : NaN;
      if (Number.isNaN(timestamp)) return 'Sin año';
      return String(new Date(timestamp).getFullYear());
    },
    header: 'Periodo',
    filterFn: facetedFilter,
    meta: { className: 'hidden lg:table-cell' }, // Visible desde pantallas de laptop (lg)
    cell: ({ row }) => {
      const event = row.original;
      const start = new Date(event.startDate);
      if (event.endDate) {
        return <span>{new Date(event.endDate).getFullYear()}</span>;
      }
      return <span>{start.getFullYear()}</span>;
    },
  },
  {
    accessorKey: 'location',
    header: 'Ubicación',
    meta: { className: 'hidden lg:table-cell' },
    cell: ({ row }) => {
      const { location } = row.original;

      return (
        <div className="flex gap-1 items-center justify-start group">
          <div className="max-w-44 truncate">
            <span>{location}</span>
          </div>
          <CopyButton
            valueToCopy={location}
            className="group-hover:opacity-100 opacity-0"
          />
        </div>
      );
    },
  },
  {
    accessorKey: 'participants',
    header: 'Organizadores',
    meta: { className: 'hidden xl:table-cell' }, // Visible solo en monitores grandes (xl)
    cell: ({ row }) => {
      const event = row.original;
      const { participants } = event;
      return (
        <div>
          {participants.length ? (
            <AvatarRow profiles={participants} />
          ) : (
            <span className="text-sm text-muted-foreground">Vacío</span>
          )}
        </div>
      );
    },
  },
  {
    accessorKey: 'products',
    header: 'Productos',
    meta: { className: 'hidden lg:table-cell' },
    cell: ({ row }) => {
      const event = row.original;
      const { products } = event;
      return <div>{products?.length}</div>;
    },
  },
  {
    id: 'owner',
    accessorFn: (event) => event.createdBy?._id ?? 'Sin propietario',
    header: 'Creado por',
    filterFn: facetedFilter,
    meta: { className: 'hidden xl:table-cell' },
    cell: ({ row }) => {
      const event = row.original;
      const { createdBy } = event;

      if (!createdBy) {
        return <div className='w-35 text-muted-foreground'>Vacío</div>;
      }

      return (
        <div className="w-35">
          <ProfileInfo
            size="sm"
            givenName={createdBy.givenName}
            familyName={createdBy.familyName}
            avatarUrl={createdBy.avatarUrl}
          />
        </div>
      );
    },
  },
  {
    accessorKey: 'createdAt',
    header: 'Fecha de creación',
    meta: { className: 'hidden xl:table-cell' },
    cell: ({ row }) => {
      const date = format(
        new Date(row.getValue('createdAt')),
        "d',' MMM 'del' yyyy kk':'mm",
        { locale: es },
      );
      return <div className="whitespace-nowrap">{date}</div>;
    },
  },
  {
    accessorKey: 'updatedAt',
    header: 'Fecha de modificación',
    meta: { className: 'hidden xl:table-cell' },
    cell: ({ row }) => {
      const date = format(
        new Date(row.getValue('updatedAt')),
        "d',' MMM 'del' yyyy kk':'mm",
        { locale: es },
      );
      return <div className="whitespace-nowrap">{date}</div>;
    },
  },
  {
    id: 'technical-report',
    header: 'Informe Técnico',
    meta: { className: 'hidden lg:table-cell' },
    cell: ({ row }) => {
      const event = row.original;
      return (
        <div className="min-w-32">
          <EventFileButton
            eventId={event._id}
            filePurpose={FilePurpose.EVENT_TECHNICAL_REPORT}
          />
        </div>
      );
    },
  },
  {
    id: 'financial-report',
    header: 'Informe Financiero',
    meta: { className: 'hidden lg:table-cell' },
    cell: ({ row }) => {
      const event = row.original;
      return (
        <div className="min-w-32">
          <EventFileButton
            eventId={event._id}
            filePurpose={FilePurpose.EVENT_FINANCIAL_REPORT}
          />
        </div>
      );
    },
  },
];

const facetedFiltersConfig: FacetedFilterConfig[] = [
  {
    columnId: 'eventScope',
    title: 'Alcance',
    options: Object.values(EventScope).map((value) => ({ value, label: value })),
  },
  {
    columnId: 'eventType',
    title: 'Tipo',
    options: Object.values(EventType).map((value) => ({ value, label: value })),
  },
  {
    columnId: 'period',
    title: 'Año',
    options: [], 
  },
  {
    columnId: 'owner',
    title: 'Propietario',
    options: [], 
  },
];

export function EventsTable({
  showHidden = true,
}: {
  showHidden?: boolean;
}) {
  const { data: events, isLoading: loadingEvents } = useGetAllEvents();
  const typedEvents = React.useMemo(
    () =>
      ((events ?? []) as IEvent[]).filter((event) =>
        showHidden
          ? event.validationStatus === ProjectValidation.UNDER_REVIEW ||
            !event.validationStatus
          : event.validationStatus === ProjectValidation.FIRST_VALIDATION ||
            event.validationStatus === ProjectValidation.FINAL_VALIDATION,
      ),
    [events, showHidden],
  );

  const yearFilterOptions = React.useMemo<FacetedFilterConfig['options']>(() => {
    if (!typedEvents.length) return [];

    const years: string[] = Array.from(
      new Set(
        typedEvents
          .map((event) => {
            const periodDate = event.endDate ?? event.startDate;
            const timestamp = periodDate ? new Date(periodDate).getTime() : NaN;
            if (Number.isNaN(timestamp)) return null;
            return String(new Date(timestamp).getFullYear());
          })
          .filter((year): year is string => Boolean(year)),
      ),
    ).sort((a, b) => Number(b) - Number(a));

    return years.map((year) => ({ label: year, value: year }));
  }, [typedEvents]);
    
  const ownerFilterOptions = React.useMemo<FacetedFilterConfig['options']>(() => {
      if (!typedEvents.length) return [];
  
      const ownersMap = new Map<string, string>();
  
      typedEvents.forEach((event) => {
        const ownerId = event.createdBy?._id ?? 'Sin propietario';
  
        if (ownersMap.has(ownerId)) {
          return;
        }
  
        if (!event.createdBy) {
          ownersMap.set(ownerId, 'Sin propietario');
          return;
        }
  
        const fullName = `${event.createdBy.givenName ?? ''} ${event.createdBy.familyName ?? ''}`.trim();
        const ownerLabel = fullName || event.createdBy.email || 'Sin nombre';
        ownersMap.set(ownerId, ownerLabel);
      });
  
      return Array.from(ownersMap.entries())
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es'));
    }, [typedEvents]);

  const eventFacetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () =>
      facetedFiltersConfig.map((filter): FacetedFilterConfig =>
        filter.columnId === 'period'
          ? { ...filter, options: yearFilterOptions }
          : filter.columnId === 'owner'
          ? { ...filter, options: ownerFilterOptions }
          : filter,
      ),
    [yearFilterOptions, ownerFilterOptions],
  );

  return (
    <div className="max-w-7xl w-full p-1">
      {loadingEvents ? (
        <LoadingMessage message="Cargando eventos" />
      ) : (
        <DataTable
          columns={columns}
          data={typedEvents}
          facetedFilters={eventFacetedFilters}
          dateSortFields={DATE_SORT_FIELDS}
          persistStateKey={showHidden ? 'events-under-review-table' : 'events-table'}
        />
      )}
    </div>
  );
}