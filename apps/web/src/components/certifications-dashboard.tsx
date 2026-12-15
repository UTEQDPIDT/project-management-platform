'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import axios from 'axios';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  ChevronRight,
  Award,
  CheckCircle2,
  Eye,
  FileUp,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CERTIFICATION_LEVELS,
  CertificationRecord,
  CertificationValidation,
  IUser,
  certificationToday,
  UserRole,
  UserType,
} from '@repo/types';
import { useUserProfile } from 'context/profile-provider';
import { api } from '@/lib/axios';
import { useCertificationCatalog } from '@/hooks/catalogs/use-certification-catalog';
import { useGetTeamPickerUsers } from '@/hooks/user';
import FilePreviewDialog from '@/components/file-preview-dialog';
import IconSquare from '@/components/icon-square';
import {
  Header,
  HeaderAction,
  HeaderDescription,
  HeaderHeading,
  HeaderTitle,
} from '@/components/header';
import { PageContent } from '@/components/page-content';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable, fuzzyFilter } from '@/components/ui/data-table';
import { DataTableFacetedFilter } from '@/components/ui/data-table-faceted-filter';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

function errorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join(', ');
  }
  return 'Ocurrió un error. Inténtalo nuevamente.';
}

function CatalogField({
  name,
  label,
  options,
  value,
}: {
  name: string;
  label: string;
  options: readonly string[];
  value?: string;
}) {
  const choices =
    value && !options.includes(value) ? [value, ...options] : options;
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Select name={name} defaultValue={value} required>
        <SelectTrigger id={name} className="w-full">
          <SelectValue placeholder="Selecciona una opción" />
        </SelectTrigger>
        <SelectContent>
          {choices.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function CertificationFilter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string[];
  options: { value: string; label: string }[];
  onChange: (value: string[]) => void;
}) {
  return (
    <DataTableFacetedFilter
      title={label}
      options={options}
      selection={{ values: value, onChange }}
    />
  );
}

const DEFAULT_FILTERS = {
  status: [] as string[],
  validation: [] as string[],
  academy: [] as string[],
  issuer: [] as string[],
  software: [] as string[],
  level: [] as string[],
  sort: 'default',
};

export function CertificationsDashboard() {
  const { user } = useUserProfile();
  const admin = user.role === UserRole.ADMIN;
  const canWrite = admin || user.type === UserType.MAESTRO;
  const canValidate = user.canValidateElements;
  const [validationView, setValidationView] = useState(false);
  const showValidation = !admin && canValidate && validationView;
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'individual' | 'batch'>('individual');
  const [editing, setEditing] = useState<CertificationRecord | null>(null);
  const [customAdvisor, setCustomAdvisor] = useState(false);
  const [advisorId, setAdvisorId] = useState('');
  const [viewing, setViewing] = useState<CertificationRecord | null>(null);
  const [deleting, setDeleting] = useState<CertificationRecord | null>(null);
  const [uploadBatch, setUploadBatch] = useState<string | null>(null);
  const [expandedBatches, setExpandedBatches] = useState<Set<string>>(
    new Set(),
  );
  const [batchSearch, setBatchSearch] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const queryClient = useQueryClient();
  const certifications = useQuery({
    queryKey: ['certifications', user._id],
    queryFn: async () =>
      (await api.get<CertificationRecord[]>('/certifications')).data,
  });
  const validationQueue = useQuery({
    queryKey: ['certifications-validation', user._id],
    queryFn: async () =>
      (await api.get<CertificationRecord[]>('/certifications/validation')).data,
    enabled: showValidation,
  });
  const activeCertifications =
    showValidation ? validationQueue : certifications;
  const academies = useCertificationCatalog('academies', open && canWrite);
  const issuers = useCertificationCatalog('issuers', open && canWrite);
  const software = useCertificationCatalog('software', open && canWrite);
  const advisors = useGetTeamPickerUsers(open && canWrite && customAdvisor);
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['certifications'] }),
      queryClient.invalidateQueries({ queryKey: ['certifications-validation'] }),
    ]);
  };
  const save = useMutation({
    mutationFn: async (form: FormData) =>
      editing
        ? api.patch(`/certifications/${editing._id}`, form)
        : api.post(
            mode === 'batch' ? '/certifications/batches' : '/certifications',
            form,
          ),
    onSuccess: async () => {
      await refresh();
      setOpen(false);
      setEditing(null);
      toast.success('Certificación guardada.');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => api.delete(`/certifications/${id}`),
    onSuccess: async () => {
      await refresh();
      setDeleting(null);
      toast.success('Certificación eliminada.');
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const upload = useMutation({
    mutationFn: async ({ batch, form }: { batch: string; form: FormData }) =>
      api.post(`/certifications/batches/${batch}/files`, form),
    onSuccess: async ({ data }) => {
      await refresh();
      setUploadBatch(null);
      toast.success(`${data.count} archivos asignados.`);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const validation = useMutation({
    mutationFn: async ({ record, approve }: { record: CertificationRecord; approve: boolean }) =>
      api.post(
        `/certifications/${record._id}/${approve ? 'validate' : 'cancel-validation'}`,
      ),
    onSuccess: async (_data, variables) => {
      await refresh();
      toast.success(
        variables.approve ? 'Certificación validada.' : 'Validación cancelada.',
      );
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  useEffect(() => {
    if (!previewId) return;
    const controller = new AbortController();
    let active = true;
    let url: string | null = null;
    setPreviewUrl(null);
    setPreviewError(null);
    setPreviewLoading(true);
    api
      .get<Blob>(
        showValidation ? `/certifications/validation/${previewId}/file` : `/certifications/${previewId}/file`,
        { responseType: 'blob', signal: controller.signal },
      )
      .then(({ data }) => {
        if (active) {
          url = URL.createObjectURL(data);
          setPreviewUrl(url);
        }
      })
      .catch(() => {
        if (active) setPreviewError('No se pudo cargar el archivo.');
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [previewId, previewAttempt, showValidation]);

  function recordActions(record: CertificationRecord) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Acciones">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setViewing(record)}>
            <Eye /> Ver certificación
          </DropdownMenuItem>
          {canValidate && (
            <DropdownMenuItem
              disabled={validation.isPending}
              onSelect={() => validation.mutate({
                record,
                approve: record.validationStatus !== CertificationValidation.VALIDATED,
              })}
            >
              {record.validationStatus === CertificationValidation.VALIDATED ? (
                <><RotateCcw /> Cancelar validación</>
              ) : (
                <><CheckCircle2 /> Validar</>
              )}
            </DropdownMenuItem>
          )}
          {canWrite && !showValidation && (
            <>
              <DropdownMenuItem
                onSelect={() => {
                  setEditing(record);
                  setCustomAdvisor(
                    !!record.advisor && record.advisor._id !== user._id,
                  );
                  setAdvisorId(record.advisor?._id ?? '');
                  setMode('individual');
                  setOpen(true);
                }}
              >
                <Pencil /> Editar
              </DropdownMenuItem>
              {record.batch && (
                <DropdownMenuItem
                  onSelect={() => setUploadBatch(record.batch!._id)}
                >
                  <FileUp /> Subir archivos del lote
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setDeleting(record)}
              >
                <Trash2 /> Eliminar
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function columns(): ColumnDef<CertificationRecord>[] {
    return [
      ...(admin || showValidation
        ? [
            {
              id: 'advisor',
              header: 'Asesor',
              accessorFn: (row: CertificationRecord) =>
                row.advisor
                  ? `${row.advisor.givenName} ${row.advisor.familyName}`
                  : 'No disponible',
            },
          ]
        : []),
      { accessorKey: 'academy', header: 'Academia' },
      { accessorKey: 'issuer', header: 'Emisor' },
      { accessorKey: 'software', header: 'Software' },
      { accessorKey: 'level', header: 'Nivel' },
      {
        accessorKey: 'issueDate',
        header: 'Fecha de emisión',
        cell: ({ row }) =>
          format(parseISO(row.original.issueDate.slice(0, 10)), 'dd/MM/yyyy', {
            locale: es,
          }),
      },
      {
        accessorKey: 'status',
        header: 'Estado',
        cell: ({ row }) => (
          <Badge
            variant={row.original.status === 'completed' ? 'green' : 'orange'}
          >
            {row.original.status === 'completed' ? 'Completado' : 'Solicitado'}
          </Badge>
        ),
      },
      {
        accessorKey: 'validationStatus',
        header: 'Validación',
        cell: ({ row }) => (
          <Badge variant={row.original.validationStatus === CertificationValidation.VALIDATED ? 'green' : 'gray'}>
            {row.original.validationStatus === CertificationValidation.VALIDATED ? 'Validada' : 'En revisión'}
          </Badge>
        ),
      },
      {
        accessorKey: 'studentName',
        header: 'Estudiante',
        filterFn: fuzzyFilter,
      },
      { accessorKey: 'studentEmail', header: 'Correo' },
      {
        id: 'actions',
        header: 'Acciones',
        cell: ({ row }) => recordActions(row.original),
      },
    ];
  }

  const allRecords = activeCertifications.data ?? [];
  const options = (values: string[]) =>
    [...new Set(values.filter(Boolean))]
      .sort((first, second) => first.localeCompare(second))
      .map((value) => ({ value, label: value }));
  const filteredRecords = allRecords
    .filter((record) =>
      (!filters.status.length || filters.status.includes(record.status)) &&
      (!filters.validation.length || filters.validation.includes(record.validationStatus)) &&
      (!filters.academy.length || filters.academy.includes(record.academy)) &&
      (!filters.issuer.length || filters.issuer.includes(record.issuer)) &&
      (!filters.software.length || filters.software.includes(record.software)) &&
      (!filters.level.length || filters.level.includes(record.level)),
    )
    .sort((first, second) => filters.sort === 'default' ? 0 : (filters.sort === 'oldest' ? 1 : -1) * (
      (first.createdAt ? new Date(first.createdAt).getTime() : 0) -
      (second.createdAt ? new Date(second.createdAt).getTime() : 0)
    ));
  const batchGroups = Array.from(
    filteredRecords.reduce((batches, record) => {
      if (record.batch) {
        const records = batches.get(record.batch._id) ?? [];
        records.push(record);
        batches.set(record.batch._id, records);
      }
      return batches;
    }, new Map<string, CertificationRecord[]>()),
  );
  const search = batchSearch.trim().toLocaleLowerCase();
  const visibleBatches = batchGroups.flatMap(([id, records]) => {
    const advisorNames = [
      ...new Set(
        records.map((record) =>
          record.advisor
            ? `${record.advisor.givenName} ${record.advisor.familyName}`
            : 'No disponible',
        ),
      ),
    ];
    const matchesGroup = `${records[0]?.batch?.group ?? ''} ${advisorNames.join(' ')}`
      .toLocaleLowerCase()
      .includes(search);
    const visibleRecords = matchesGroup
      ? records
      : records.filter((record) =>
          `${record.studentName} ${record.studentEmail}`
            .toLocaleLowerCase()
            .includes(search),
        );
    return visibleRecords.length
      ? [{ id, records, visibleRecords, advisorNames }]
      : [];
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (customAdvisor) {
      if (!advisorId || advisorId === user._id)
        return toast.error('Selecciona otro asesor.');
      form.set('advisorId', advisorId);
    } else if (editing) {
      form.set('advisorId', user._id);
    }
    const file = form.get('file');
    if (file instanceof File && !file.size) form.delete('file');
    if (file instanceof File && file.size > 5 * 1024 * 1024)
      return toast.error('El archivo excede 5 MiB.');
    save.mutate(form);
  }

  return (
    <div className="w-full min-h-screen">
      <Header>
        <HeaderHeading>
          <HeaderTitle>
            {canWrite || showValidation ? 'Certificaciones' : 'Mis certificaciones'}
          </HeaderTitle>
          <HeaderDescription>
            {canWrite
              ? 'Consulta y administra las certificaciones.'
              : 'Consulta tus certificaciones.'}
          </HeaderDescription>
        </HeaderHeading>
        {canWrite && !showValidation && (
          <HeaderAction>
            <Button
              onClick={() => {
                setEditing(null);
                setCustomAdvisor(false);
                setAdvisorId('');
                setMode('individual');
                setOpen(true);
              }}
            >
              <Plus /> Añadir certificado
            </Button>
          </HeaderAction>
        )}
      </Header>
      <PageContent className="flex flex-col gap-8 overflow-hidden">
        {canValidate && !admin && <div className="flex w-full flex-wrap gap-2">
          <Button size="sm" variant={!validationView ? 'default' : 'outline'} onClick={() => { setValidationView(false); setFilters(DEFAULT_FILTERS); setBatchSearch(''); }}>{admin ? 'Todas las certificaciones' : 'Mis certificaciones'}</Button>
          <Button size="sm" variant={validationView ? 'default' : 'outline'} onClick={() => { setValidationView(true); setFilters(DEFAULT_FILTERS); setBatchSearch(''); }}>Validaciones</Button>
        </div>}
        {activeCertifications.isLoading && <p>Cargando certificaciones...</p>}
        {activeCertifications.isError && (
          <div role="alert">
            <p>No se pudieron cargar las certificaciones.</p>
            <Button variant="outline" onClick={() => activeCertifications.refetch()}>
              Reintentar
            </Button>
          </div>
        )}
        {activeCertifications.isSuccess && <div className="flex w-full flex-wrap gap-2">
          <CertificationFilter label="Estado" value={filters.status} onChange={(value) => setFilters({ ...filters, status: value })} options={[{ value: 'requested', label: 'Solicitado' }, { value: 'completed', label: 'Completado' }]} />
          <CertificationFilter label="Validación" value={filters.validation} onChange={(value) => setFilters({ ...filters, validation: value })} options={[{ value: CertificationValidation.UNDER_REVIEW, label: 'En revisión' }, { value: CertificationValidation.VALIDATED, label: 'Validada' }]} />
          <CertificationFilter label="Academia" value={filters.academy} onChange={(value) => setFilters({ ...filters, academy: value })} options={options(allRecords.map((record) => record.academy))} />
          <CertificationFilter label="Emisor" value={filters.issuer} onChange={(value) => setFilters({ ...filters, issuer: value })} options={options(allRecords.map((record) => record.issuer))} />
          <CertificationFilter label="Software" value={filters.software} onChange={(value) => setFilters({ ...filters, software: value })} options={options(allRecords.map((record) => record.software))} />
          <CertificationFilter label="Nivel" value={filters.level} onChange={(value) => setFilters({ ...filters, level: value })} options={options([...CERTIFICATION_LEVELS])} />
          <Select value={filters.sort} onValueChange={(value) => setFilters({ ...filters, sort: value })}>
            <SelectTrigger aria-label="Fecha de creación" className="w-full sm:w-52"><SelectValue placeholder="Fecha de creación" /></SelectTrigger>
            <SelectContent><SelectItem value="default">Fecha de creación</SelectItem><SelectItem value="newest">Más recientes primero</SelectItem><SelectItem value="oldest">Más antiguos primero</SelectItem></SelectContent>
          </Select>
          {(filters.status.length > 0 || filters.validation.length > 0 || filters.academy.length > 0 || filters.issuer.length > 0 || filters.software.length > 0 || filters.level.length > 0 || filters.sort !== 'default' || batchSearch) && (
            <Button variant="ghost" size="sm" onClick={() => { setFilters(DEFAULT_FILTERS); setBatchSearch(''); }}>Limpiar <X /></Button>
          )}
        </div>}
        {activeCertifications.isSuccess &&
          (canWrite || showValidation ? (
            <>
              <section className="w-full min-w-0 space-y-4">
                <h2 className="text-lg font-semibold">
                  Certificaciones individuales
                </h2>
                <DataTable
                  data={filteredRecords.filter((record) => !record.batch)}
                  columns={columns()}
                  searchColumnId="studentName"
                />
              </section>
              <section className="w-full min-w-0 space-y-4">
                <h2 className="text-lg font-semibold">
                  Certificaciones por lote
                </h2>
                <Input
                  aria-label="Buscar certificaciones por lote"
                  placeholder="Buscar por grupo, asesor o estudiante..."
                  value={batchSearch}
                  onChange={(event) => {
                    const value = event.target.value;
                    setBatchSearch(value);
                    const query = value.trim().toLocaleLowerCase();
                    if (query) {
                      setExpandedBatches(new Set(batchGroups
                        .filter(([, records]) => records.some((record) =>
                          `${record.studentName} ${record.studentEmail}`
                            .toLocaleLowerCase().includes(query),
                        ))
                        .map(([id]) => id)));
                    }
                  }}
                  className="max-w-sm"
                />
                <div className="w-full overflow-hidden rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Estudiante</TableHead>
                        <TableHead>Correo</TableHead>
                        <TableHead>Academia</TableHead>
                        <TableHead>Emisor</TableHead>
                        <TableHead>Software</TableHead>
                        <TableHead>Nivel</TableHead>
                        <TableHead>Fecha de emisión</TableHead>
                        <TableHead>Estado</TableHead>
                        <TableHead>Validación</TableHead>
                        <TableHead>Asesor</TableHead>
                        <TableHead>Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    {visibleBatches.map(({ id, records, visibleRecords, advisorNames }) => (
                      <TableBody key={id}>
                        <TableRow className="bg-muted/40">
                          <TableCell colSpan={11} className="whitespace-normal p-0">
                            <button
                              type="button"
                              className="flex w-full items-center gap-2 px-3 py-3 text-left font-medium"
                              aria-expanded={expandedBatches.has(id)}
                              onClick={() => setExpandedBatches((current) => {
                                const next = new Set(current);
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              })}
                            >
                              <ChevronRight
                                className={`size-4 shrink-0 transition-transform ${expandedBatches.has(id) ? 'rotate-90' : ''}`}
                              />
                              <span>
                                Grupo {records[0]?.batch?.group} · {records.length}{' '}
                                {records.length === 1 ? 'estudiante' : 'estudiantes'} ·{' '}
                                Asesor: {advisorNames.join(', ')}
                              </span>
                            </button>
                          </TableCell>
                        </TableRow>
                        {expandedBatches.has(id) && visibleRecords.map((record) => (
                          <TableRow key={record._id}>
                            <TableCell className="pl-9">{record.studentName}</TableCell>
                            <TableCell>{record.studentEmail}</TableCell>
                            <TableCell>{record.academy}</TableCell>
                            <TableCell>{record.issuer}</TableCell>
                            <TableCell>{record.software}</TableCell>
                            <TableCell>{record.level}</TableCell>
                            <TableCell>
                              {format(parseISO(record.issueDate.slice(0, 10)), 'dd/MM/yyyy', { locale: es })}
                            </TableCell>
                            <TableCell>
                              <Badge variant={record.status === 'completed' ? 'green' : 'orange'}>
                                {record.status === 'completed' ? 'Completado' : 'Solicitado'}
                              </Badge>
                            </TableCell>
                            <TableCell><Badge variant={record.validationStatus === CertificationValidation.VALIDATED ? 'green' : 'gray'}>{record.validationStatus === CertificationValidation.VALIDATED ? 'Validada' : 'En revisión'}</Badge></TableCell>
                            <TableCell>
                              {record.advisor ? `${record.advisor.givenName} ${record.advisor.familyName}` : 'No disponible'}
                            </TableCell>
                            <TableCell>{recordActions(record)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    ))}
                    {!visibleBatches.length && (
                      <TableBody>
                        <TableRow>
                          <TableCell colSpan={11} className="h-24 text-center">
                            {batchGroups.length ? 'No se encontraron datos.' : 'No hay certificaciones por lote.'}
                          </TableCell>
                        </TableRow>
                      </TableBody>
                    )}
                  </Table>
                </div>
              </section>
            </>
          ) : (
            <DataTable
              data={filteredRecords}
              columns={columns()}
              searchColumnId="studentName"
            />
          ))}
      </PageContent>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!save.isPending) {
            setOpen(value);
            if (!value) setEditing(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? 'Editar certificación' : 'Añadir certificación'}
            </DialogTitle>
            <DialogDescription>
              Completa los datos de la certificación.
            </DialogDescription>
          </DialogHeader>
          {!editing && (
            <div className="space-y-2">
              <Label>Tipo de registro</Label>
              <Select
                value={mode}
                onValueChange={(value: 'individual' | 'batch') =>
                  setMode(value)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="individual">Individual</SelectItem>
                  <SelectItem value="batch">Por lote</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {academies.isError || issuers.isError || software.isError ? (
            <div role="alert">
              <p>No se pudieron cargar los catálogos.</p>
              <Button
                variant="outline"
                onClick={() => {
                  academies.refetch();
                  issuers.refetch();
                  software.refetch();
                }}
              >
                Reintentar
              </Button>
            </div>
          ) : academies.isLoading || issuers.isLoading || software.isLoading ? (
            <p>Cargando catálogos...</p>
          ) : (
            <form
              key={`${editing?._id ?? 'new'}-${mode}`}
              onSubmit={submit}
              className="space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="customAdvisor"
                    checked={customAdvisor}
                    onCheckedChange={(checked) => {
                      setCustomAdvisor(checked === true);
                      if (!checked) setAdvisorId('');
                    }}
                  />
                  <Label htmlFor="customAdvisor">Seleccionar otro asesor</Label>
                </div>
                <p className="text-xs text-muted-foreground">Marca esta opción si deseas seleccionar un asesor diferente al predeterminado.</p>
                {customAdvisor &&
                  (advisors.isError ? (
                    <div role="alert">
                      <p>No se pudieron cargar los usuarios.</p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => advisors.refetch()}
                      >
                        Reintentar
                      </Button>
                    </div>
                  ) : (
                    <Select
                      value={advisorId}
                      onValueChange={setAdvisorId}
                      disabled={advisors.isLoading}
                    >
                      <SelectTrigger aria-label="Asesor" className="w-full">
                        <SelectValue
                          placeholder={
                            advisors.isLoading
                              ? 'Cargando usuarios...'
                              : 'Selecciona un asesor'
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {(advisors.data ?? [])
                          .filter((advisor: IUser) => advisor._id !== user._id && advisor.type === UserType.MAESTRO)
                          .map((advisor: IUser) => (
                            <SelectItem key={advisor._id} value={advisor._id}>
                              {advisor.givenName} {advisor.familyName} (
                              {advisor.email})
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  ))}
              </div>
              <CatalogField
                name="academy"
                label="Academia"
                options={(academies.data ?? []).map((item) => item.name)}
                value={editing?.academy}
              />
              <CatalogField
                name="issuer"
                label="Emisor"
                options={(issuers.data ?? []).map((item) => item.name)}
                value={editing?.issuer}
              />
              <CatalogField
                name="software"
                label="Software"
                options={(software.data ?? []).map((item) => item.name)}
                value={editing?.software}
              />
              <CatalogField
                name="level"
                label="Nivel"
                options={CERTIFICATION_LEVELS}
                value={editing?.level}
              />
              <div className="space-y-2">
                <Label htmlFor="issueDate">Fecha de emisión</Label>
                <p className="text-xs text-muted-foreground">Selecciona la fecha en que se emitió la certificación.</p>
                <Input
                  id="issueDate"
                  name="issueDate"
                  type="date"
                  max={certificationToday()}
                  defaultValue={editing?.issueDate.slice(0, 10)}
                  required
                />
              </div>
              {editing?.batch && (
                <div className="space-y-2">
                  <Label htmlFor="group">Grupo del lote</Label>
                  <Input
                    id="group"
                    name="group"
                    defaultValue={editing.batch.group}
                    maxLength={200}
                    required
                  />
                </div>
              )}
              {mode === 'batch' && !editing ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="group">Grupo</Label>
                    <p className="text-xs text-muted-foreground">Ingresa el nombre del grupo.</p>
                    <Input id="group" name="group" maxLength={200} required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="file">Lista de Estudiantes (CSV o XLSX)</Label>
                    <p className="text-xs text-muted-foreground">Sube un archivo <><strong>.csv</strong></> o <strong>.xlsx</strong> con la lista de estudiantes (el archivo deberá contener únicamente las columnas <strong>email</strong> y <strong>name</strong>).</p>
                    <Input
                      id="file"
                      name="file"
                      type="file"
                      accept=".csv,.xlsx"
                      required
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="studentName">Nombre del estudiante</Label>
                    <p className="text-xs text-muted-foreground">Ingresa el nombre completo del estudiante.</p>
                    <Input
                      id="studentName"
                      name="studentName"
                      defaultValue={editing?.studentName}
                      maxLength={200}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="studentEmail">Correo del estudiante</Label>
                    <p className="text-xs text-muted-foreground">Ingresa el correo institucional del estudiante.</p>
                    <Input
                      id="studentEmail"
                      name="studentEmail"
                      type="email"
                      defaultValue={editing?.studentEmail}
                      maxLength={200}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="file">Certificado PDF (opcional)</Label>
                    <p className="text-xs text-muted-foreground">Sube el voucher cuando esté disponible para marcar el estado como <strong>completado</strong>.</p>
                    <Input
                      id="file"
                      name="file"
                      type="file"
                      accept="application/pdf,.pdf"
                    />
                  </div>
                </>
              )}
              <DialogFooter>
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? 'Guardando...' : 'Guardar'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!viewing}
        onOpenChange={(value) => {
          if (!value) setViewing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <IconSquare color="purple"><Award /></IconSquare>
            <DialogTitle>{viewing?.software}</DialogTitle>
            <DialogDescription>Detalles de la certificación</DialogDescription>
          </DialogHeader>
          {viewing && (
            <div className="space-y-2 text-sm">
              <p>
                <strong>Estudiante:</strong> {viewing.studentName} (
                {viewing.studentEmail})
              </p>
              <p>
                <strong>Academia:</strong> {viewing.academy}
              </p>
              <p>
                <strong>Emisor:</strong> {viewing.issuer}
              </p>
              <p>
                <strong>Nivel:</strong> {viewing.level}
              </p>
              <p>
                <strong>Fecha:</strong> {viewing.issueDate.slice(0, 10)}
              </p>
              <p>
                <strong>Estado:</strong>{' '}
                <Badge
                  variant={viewing.status === 'completed' ? 'green' : 'orange'}
                >
                  {viewing.status === 'completed' ? 'Completado' : 'Solicitado'}
                </Badge>
              </p>
              <p>
                <strong>Validación:</strong>{' '}
                <Badge variant={viewing.validationStatus === CertificationValidation.VALIDATED ? 'green' : 'gray'}>
                  {viewing.validationStatus === CertificationValidation.VALIDATED ? 'Validada' : 'En revisión'}
                </Badge>
              </p>
              {viewing.batch && (
                <p>
                  <strong>Grupo:</strong> {viewing.batch.group}
                </p>
              )}
              <Button
                variant="outline"
                disabled={viewing.status !== 'completed'}
                onClick={() => {
                  setPreviewId(viewing._id);
                  setViewing(null);
                }}
              >
                <Eye /> Ver archivo
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!deleting}
        onOpenChange={(value) => {
          if (!value && !remove.isPending) setDeleting(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Eliminar certificación</DialogTitle>
            <DialogDescription>
              ¿Eliminar la certificación de {deleting?.studentName}? Esta acción
              no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => deleting && remove.mutate(deleting._id)}
            >
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!uploadBatch}
        onOpenChange={(value) => {
          if (!value && !upload.isPending) setUploadBatch(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Subir archivos del lote</DialogTitle>
            <DialogDescription>
              Selecciona archivos PDF nombrados con la matrícula de cada
              estudiante.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (uploadBatch)
                upload.mutate({
                  batch: uploadBatch,
                  form: new FormData(event.currentTarget),
                });
            }}
            className="space-y-4"
          >
            <Label htmlFor="files">Certificados PDF</Label>
            <Input
              id="files"
              name="files"
              type="file"
              accept="application/pdf,.pdf"
              multiple
              required
            />
            <DialogFooter>
              <Button disabled={upload.isPending} type="submit">
                {upload.isPending ? 'Subiendo...' : 'Asignar archivos'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <FilePreviewDialog
        open={previewId !== null}
        onOpenChange={(value) => {
          if (!value) setPreviewId(null);
        }}
        fileName="Certificado.pdf"
        mimeType="application/pdf"
        previewBlobUrl={previewUrl}
        isLoading={previewLoading}
        errorMessage={previewError}
        onRetry={() => setPreviewAttempt((attempt) => attempt + 1)}
      />
    </div>
  );
}
