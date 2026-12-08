'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import axios from 'axios';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Award, Eye, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  CERTIFICATION_LEVELS,
  CertificationRecord,
  certificationToday,
  UserType,
} from '@repo/types';
import { api } from '@/lib/axios';
import { useCertificationCatalog } from '@/hooks/catalogs/use-certification-catalog';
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
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  DataTable,
  facetedFilter,
  fuzzyFilter,
  type FacetedFilterConfig,
} from '@/components/ui/data-table';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const MAX_FILE_SIZE = 5 * 1024 * 1024;

function formatIssueDate(value: string) {
  return format(parseISO(value.slice(0, 10)), "d 'de' MMMM 'de' yyyy", {
    locale: es,
  });
}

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
}: {
  name: string;
  label: string;
  options: readonly string[];
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Select name={name} required>
        <SelectTrigger id={name} className="w-full">
          <SelectValue placeholder="Selecciona una opción" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CertificationsDashboard({ admin }: { admin: boolean }) {
  const [open, setOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const queryClient = useQueryClient();
  const queryKey = ['certifications', admin ? 'admin' : 'user'];
  const certifications = useQuery({
    queryKey,
    queryFn: async () =>
      (await api.get<CertificationRecord[]>('/certifications')).data,
  });
  const academies = useCertificationCatalog('academies', open && !admin);
  const issuers = useCertificationCatalog('issuers', open && !admin);
  const software = useCertificationCatalog('software', open && !admin);
  const filters = useMemo<FacetedFilterConfig[]>(() => {
    const records = certifications.data ?? [];
    const options = (values: string[]) =>
      [...new Set(values)].sort().map((value) => ({ label: value, value }));
    return [
      {
        columnId: 'userType',
        title: 'Tipo de usuario',
        options: options(Object.values(UserType)),
      },
      {
        columnId: 'academy',
        title: 'Academia',
        options: options(records.map((record) => record.academy)),
      },
      {
        columnId: 'issuer',
        title: 'Emisor',
        options: options(records.map((record) => record.issuer)),
      },
      {
        columnId: 'software',
        title: 'Software',
        options: options(records.map((record) => record.software)),
      },
      {
        columnId: 'level',
        title: 'Nivel',
        options: options([...CERTIFICATION_LEVELS]),
      },
    ];
  }, [certifications.data]);
  const create = useMutation({
    mutationFn: async (form: FormData) => api.post('/certifications', form),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['certifications'] });
      setOpen(false);
      toast.success('Certificación registrada.');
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
        if (!active) return;
        url = URL.createObjectURL(data);
        setPreviewUrl(url);
      })
      .catch(() => {
        if (active)
          setPreviewError('No se pudo cargar la vista previa del archivo.');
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

  const columns = useMemo<ColumnDef<CertificationRecord>[]>(
    () => [
      {
        id: 'user',
        accessorFn: (row) =>
          row.user
            ? `${row.user.givenName} ${row.user.familyName}`
            : 'Usuario no disponible',
        header: 'Usuario',
        filterFn: fuzzyFilter,
      },
      {
        id: 'userType',
        accessorFn: (row) => row.user?.type ?? 'No disponible',
        header: 'Tipo de usuario',
        filterFn: facetedFilter,
      },
      { accessorKey: 'academy', header: 'Academia', filterFn: facetedFilter },
      { accessorKey: 'issuer', header: 'Emisor', filterFn: facetedFilter },
      { accessorKey: 'software', header: 'Software', filterFn: facetedFilter },
      { accessorKey: 'level', header: 'Nivel', filterFn: facetedFilter },
      {
        accessorKey: 'issueDate',
        header: 'Fecha de emisión',
        cell: ({ row }) => formatIssueDate(row.original.issueDate),
      },
      {
        id: 'actions',
        header: 'Acciones',
        cell: ({ row }) => (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPreviewId(row.original._id)}
          >
            <Eye /> Ver archivo
          </Button>
        ),
      },
    ],
    [],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const issueDate = form.get('issueDate');
    if (typeof issueDate !== 'string' || issueDate > certificationToday()) {
      toast.error('La fecha de emisión no puede ser futura.');
      return;
    }
    const file = form.get('file');
    if (
      !(file instanceof File) ||
      file.size === 0 ||
      file.size > MAX_FILE_SIZE
    ) {
      toast.error('Selecciona un PDF de hasta 5 MiB.');
      return;
    }
    create.mutate(form);
  }

  return (
    <div className="w-full min-h-screen">
      <Header>
        <HeaderHeading>
          <HeaderTitle>
            {admin ? 'Certificaciones' : 'Mis Certificaciones'}
          </HeaderTitle>
          <HeaderDescription>
            {admin
              ? 'Consulta las certificaciones registradas.'
              : 'Registra y consulta tus certificaciones.'}
          </HeaderDescription>
        </HeaderHeading>
        {!admin && (
          <HeaderAction className="w-full sm:w-auto mt-4 sm:mt-0">
            <Button className="w-full sm:w-auto" onClick={() => setOpen(true)}>
              <Plus className="w-4 h-4" /> Añadir Certificado
            </Button>
          </HeaderAction>
        )}
      </Header>
      <PageContent className="flex flex-col gap-6 w-full max-w-full overflow-hidden">
        {certifications.isLoading && <p>Cargando certificaciones...</p>}
        {certifications.isError && (
          <div role="alert" className="space-y-2">
            <p>No se pudieron cargar las certificaciones.</p>
            <Button variant="outline" onClick={() => certifications.refetch()}>
              Reintentar
            </Button>
          </div>
        )}
        {certifications.isSuccess && admin && (
          <DataTable
            data={certifications.data}
            columns={columns}
            searchColumnId="user"
            facetedFilters={filters}
            persistStateKey="certifications-table"
          />
        )}
        {certifications.isSuccess &&
          !admin &&
          (certifications.data.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Award />
                </EmptyMedia>
                <EmptyTitle>No tienes certificaciones</EmptyTitle>
                <EmptyDescription>
                  Añade tu primera certificación para consultarla aquí.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="grid gap-4 grid-cols-1 lg:grid-cols-3">
              {certifications.data.map((certification) => (
                <Card
                  key={certification._id}
                  className="w-full min-w-0 overflow-hidden hover:shadow-xl transition-shadow duration-200"
                >
                  <CardHeader>
                    <div className="flex items-center gap-2 min-w-0">
                      <IconSquare color="purple">
                        <Award />
                      </IconSquare>
                      <CardTitle className="min-w-0 break-words leading-5">
                        {certification.software}
                      </CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3 text-sm">
                    <div className="flex flex-wrap gap-1">
                      <Badge variant="outline">{certification.academy}</Badge>
                      <Badge variant="outline">
                        Nivel {certification.level}
                      </Badge>
                    </div>
                    <p>
                      <span className="text-muted-foreground">Emisor:</span>{' '}
                      {certification.issuer}
                    </p>
                    <p>
                      <span className="text-muted-foreground">
                        Fecha de emisión:
                      </span>{' '}
                      {formatIssueDate(certification.issueDate)}
                    </p>
                  </CardContent>
                  <CardFooter>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPreviewId(certification._id)}
                    >
                      <Eye /> Ver archivo
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          ))}
      </PageContent>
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
      {!admin && (
        <Dialog
          open={open}
          onOpenChange={(value) => {
            if (!create.isPending) setOpen(value);
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Añadir Certificado</DialogTitle>
              <DialogDescription>
                Completa los datos y adjunta el certificado en PDF (máximo 5
                MiB).
              </DialogDescription>
            </DialogHeader>
            {academies.isError || issuers.isError || software.isError ? (
              <div role="alert" className="space-y-2">
                <p>No se pudieron cargar los catálogos de certificaciones.</p>
                <Button
                  variant="outline"
                  onClick={() => {
                    if (academies.isError) academies.refetch();
                    if (issuers.isError) issuers.refetch();
                    if (software.isError) software.refetch();
                  }}
                >
                  Reintentar
                </Button>
              </div>
            ) : academies.isLoading ||
              issuers.isLoading ||
              software.isLoading ? (
              <p>Cargando catálogos...</p>
            ) : !academies.data?.length ||
              !issuers.data?.length ||
              !software.data?.length ? (
              <p>
                No hay opciones disponibles en todos los catálogos. Contacta a
                un administrador.
              </p>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <CatalogField
                  name="academy"
                  label="Academia"
                  options={(academies.data ?? []).map((item) => item.name)}
                />
                <CatalogField
                  name="issuer"
                  label="Emisor"
                  options={(issuers.data ?? []).map((item) => item.name)}
                />
                <CatalogField
                  name="software"
                  label="Software"
                  options={(software.data ?? []).map((item) => item.name)}
                />
                <CatalogField
                  name="level"
                  label="Nivel"
                  options={CERTIFICATION_LEVELS}
                />
                <div className="space-y-2">
                  <Label htmlFor="issueDate">Fecha de emisión</Label>
                  <Input
                    id="issueDate"
                    name="issueDate"
                    type="date"
                    max={certificationToday()}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="file">Certificado PDF</Label>
                  <Input
                    id="file"
                    name="file"
                    type="file"
                    accept="application/pdf,.pdf"
                    required
                    onChange={(event) => {
                      if (
                        (event.currentTarget.files?.[0]?.size ?? 0) >
                        MAX_FILE_SIZE
                      ) {
                        event.currentTarget.value = '';
                        toast.error('Selecciona un PDF de hasta 5 MiB.');
                      }
                    }}
                  />
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={create.isPending}>
                    {create.isPending ? 'Guardando...' : 'Guardar certificado'}
                  </Button>
                </DialogFooter>
              </form>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
