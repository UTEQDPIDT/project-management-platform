'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import axios from 'axios';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Eye,
  FileUp,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CERTIFICATION_LEVELS,
  CertificationRecord,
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

export function CertificationsDashboard() {
  const { user } = useUserProfile();
  const admin = user.role === UserRole.ADMIN;
  const canWrite = admin || user.type === UserType.MAESTRO;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'individual' | 'batch'>('individual');
  const [editing, setEditing] = useState<CertificationRecord | null>(null);
  const [customAdvisor, setCustomAdvisor] = useState(false);
  const [advisorId, setAdvisorId] = useState('');
  const [viewing, setViewing] = useState<CertificationRecord | null>(null);
  const [deleting, setDeleting] = useState<CertificationRecord | null>(null);
  const [uploadBatch, setUploadBatch] = useState<string | null>(null);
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
  const academies = useCertificationCatalog('academies', open && canWrite);
  const issuers = useCertificationCatalog('issuers', open && canWrite);
  const software = useCertificationCatalog('software', open && canWrite);
  const advisors = useGetTeamPickerUsers(open && canWrite && customAdvisor);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ['certifications'] });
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

  useEffect(() => {
    if (!previewId) return;
    const controller = new AbortController();
    let active = true;
    let url: string | null = null;
    setPreviewUrl(null);
    setPreviewError(null);
    setPreviewLoading(true);
    api
      .get<Blob>(`/certifications/${previewId}/file`, {
        responseType: 'blob',
        signal: controller.signal,
      })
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
  }, [previewId, previewAttempt]);

  function columns(batch: boolean): ColumnDef<CertificationRecord>[] {
    return [
      ...(admin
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
        accessorKey: 'studentName',
        header: 'Estudiante',
        filterFn: fuzzyFilter,
      },
      { accessorKey: 'studentEmail', header: 'Correo' },
      ...(batch
        ? [
            {
              id: 'group',
              header: 'Grupo',
              accessorFn: (row: CertificationRecord) => row.batch?.group ?? '',
            },
          ]
        : []),
      {
        id: 'actions',
        header: 'Acciones',
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Acciones">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setViewing(row.original)}>
                <Eye /> Ver certificación
              </DropdownMenuItem>
              {canWrite && (
                <>
                  <DropdownMenuItem
                    onSelect={() => {
                      setEditing(row.original);
                      setCustomAdvisor(
                        !!row.original.advisor &&
                          row.original.advisor._id !== user._id,
                      );
                      setAdvisorId(row.original.advisor?._id ?? '');
                      setMode('individual');
                      setOpen(true);
                    }}
                  >
                    <Pencil /> Editar
                  </DropdownMenuItem>
                  {row.original.batch && (
                    <DropdownMenuItem
                      onSelect={() => setUploadBatch(row.original.batch!._id)}
                    >
                      <FileUp /> Subir archivos del lote
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setDeleting(row.original)}
                  >
                    <Trash2 /> Eliminar
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ];
  }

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
            {canWrite ? 'Certificaciones' : 'Mis certificaciones'}
          </HeaderTitle>
          <HeaderDescription>
            {canWrite
              ? 'Consulta y administra las certificaciones.'
              : 'Consulta tus certificaciones.'}
          </HeaderDescription>
        </HeaderHeading>
        {canWrite && (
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
        {certifications.isLoading && <p>Cargando certificaciones...</p>}
        {certifications.isError && (
          <div role="alert">
            <p>No se pudieron cargar las certificaciones.</p>
            <Button variant="outline" onClick={() => certifications.refetch()}>
              Reintentar
            </Button>
          </div>
        )}
        {certifications.isSuccess &&
          (canWrite ? (
            <>
              <section className="w-full min-w-0 space-y-4">
                <h2 className="text-lg font-semibold">
                  Certificaciones individuales
                </h2>
                <DataTable
                  data={certifications.data.filter((record) => !record.batch)}
                  columns={columns(false)}
                  searchColumnId="studentName"
                />
              </section>
              <section className="w-full min-w-0 space-y-4">
                <h2 className="text-lg font-semibold">
                  Certificaciones por lote
                </h2>
                {Array.from(
                  certifications.data.reduce((batches, record) => {
                    if (record.batch) {
                      const records = batches.get(record.batch._id) ?? [];
                      records.push(record);
                      batches.set(record.batch._id, records);
                    }
                    return batches;
                  }, new Map<string, CertificationRecord[]>()),
                ).map(([id, records]) => (
                  <details key={id} className="w-full min-w-0 border-b">
                    <summary className="cursor-pointer py-3 font-medium">
                      Grupo {records[0]?.batch?.group} · {records.length}{' '}
                      {records.length === 1 ? 'estudiante' : 'estudiantes'} ·{' '}
                      {id.slice(-6)}
                    </summary>
                    <div className="pb-4">
                      <DataTable
                        data={records}
                        columns={columns(true)}
                        searchColumnId="studentName"
                      />
                    </div>
                  </details>
                ))}
                {!certifications.data.some((record) => record.batch) && (
                  <p className="text-sm text-muted-foreground">
                    No hay certificaciones por lote.
                  </p>
                )}
              </section>
            </>
          ) : (
            <DataTable
              data={certifications.data}
              columns={columns(false)}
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
                          .filter((advisor: IUser) => advisor._id !== user._id)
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
                    <Input id="group" name="group" maxLength={200} required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="file">Estudiantes (CSV o XLSX)</Label>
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
