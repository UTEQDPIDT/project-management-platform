'use client';

import { useFiles } from '@/hooks/files';
import { copyValue, formatFileSize, trimFileNameMiddle } from '@/lib/utils';
import { downloadFile, getFileBlobUrl } from '@/services/files.service';
import { CertificationRecord, IFile } from '@repo/types';
import { useQuery } from '@tanstack/react-query';
import { useUserProfile } from 'context/profile-provider';
import { api } from '@/lib/axios';
import { ColumnDef } from '@tanstack/react-table';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Copy, Download, Eye, MoreHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import LoadingMessage from './loading-message';
import { ProfileInfo } from './profile-info';
import { Button } from './ui/button';
import { DataTable, fuzzyFilter } from './ui/data-table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import FilePreviewDialog from './file-preview-dialog';
import { toast } from 'sonner';

type RecognitionFile = {
  _id: string;
  folio: string;
  userName: string;
  projectName: string;
  issuedAt: string;
};

type DocumentFile = {
  id: string;
  name: string;
  recipient: string;
  date: string;
  kind: string;
  path: string;
};

function DocumentFileActions({ file }: { file: DocumentFile }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => () => controller.current?.abort(), []);

  async function loadPreview() {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setOpen(true);
    setLoading(true);
    setError(null);
    setUrl(null);
    try {
      const { data } = await api.get<Blob>(file.path, {
        responseType: 'blob',
        signal: request.signal,
      });
      if (!request.signal.aborted) setUrl(URL.createObjectURL(data));
    } catch {
      if (!request.signal.aborted)
        setError('No se pudo cargar la vista previa del archivo.');
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }

  async function download() {
    try {
      const { data } = await api.get<Blob>(file.path, { responseType: 'blob' });
      const downloadUrl = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = file.name;
      link.click();
      URL.revokeObjectURL(downloadUrl);
    } catch {
      toast.error('No se pudo descargar el archivo.');
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Acciones">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={loadPreview}>
            <Eye /> Ver archivo
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={download}>
            <Download /> Descargar archivo
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FilePreviewDialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) {
            controller.current?.abort();
            setUrl(null);
            setLoading(false);
          }
        }}
        fileName={file.name}
        mimeType="application/pdf"
        previewBlobUrl={url}
        isLoading={loading}
        errorMessage={error}
        onRetry={loadPreview}
        onDownload={download}
      />
    </>
  );
}

function DocumentFilesTable() {
  const { user } = useUserProfile();
  const recognitions = useQuery({
    queryKey: ['recognitions'],
    queryFn: async () => (await api.get<RecognitionFile[]>('/documents')).data,
  });
  const certifications = useQuery({
    queryKey: ['certifications', user._id],
    queryFn: async () =>
      (await api.get<CertificationRecord[]>('/certifications')).data,
  });
  const records: DocumentFile[] = [
    ...(recognitions.data ?? []).map((record) => ({
      id: record._id,
      name: `Constancia - ${record.folio}.pdf`,
      recipient: record.userName,
      date: record.issuedAt,
      kind: 'Constancia',
      path: `/documents/${record._id}/file`,
    })),
    ...(certifications.data ?? [])
      .filter((record) => record.status === 'completed')
      .map((record) => ({
        id: record._id,
        name: `Certificado - ${record.studentName}.pdf`,
        recipient: record.studentName,
        date: record.issueDate,
        kind: 'Certificación',
        path: `/certifications/${record._id}/file`,
      })),
  ];
  const columns: ColumnDef<DocumentFile>[] = [
    { accessorKey: 'name', header: 'Nombre', filterFn: fuzzyFilter },
    { accessorKey: 'kind', header: 'Tipo' },
    { accessorKey: 'recipient', header: 'Destinatario' },
    {
      accessorKey: 'date',
      header: 'Fecha de emisión',
      cell: ({ row }) =>
        format(parseISO(row.original.date.slice(0, 10)), 'dd/MM/yyyy'),
    },
    {
      id: 'actions',
      header: 'Acciones',
      cell: ({ row }) => <DocumentFileActions file={row.original} />,
    },
  ];
  return (
    <section className="w-full min-w-0 space-y-4">
      <h2 className="text-lg font-semibold">Constancias y certificados</h2>
      {(recognitions.isLoading || certifications.isLoading) && (
        <LoadingMessage message="Cargando documentos" />
      )}
      {recognitions.isError && (
        <div role="alert">
          No se pudieron cargar las constancias.{' '}
          <Button variant="outline" onClick={() => recognitions.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {certifications.isError && (
        <div role="alert">
          No se pudieron cargar los certificados.{' '}
          <Button variant="outline" onClick={() => certifications.refetch()}>
            Reintentar
          </Button>
        </div>
      )}
      {(recognitions.isSuccess || certifications.isSuccess) && (
        <DataTable data={records} columns={columns} searchColumnId="name" />
      )}
    </section>
  );
}

function FileRowActions({ file }: { file: IFile }) {
  const [isViewerOpen, setIsViewerOpen] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const isPdf = file.mimetype === 'application/pdf';
  const isImage = file.mimetype?.startsWith('image/');
  const canPreview = isPdf || isImage;

  const handleDownload = async () => {
    try {
      await downloadFile(file._id, file.originalName);
    } catch (error) {
      console.error('Failed to download file:', error);
    }
  };

  const handleOpenPreview = async () => {
    if (!canPreview) return;

    try {
      setIsViewerOpen(true);
      setIsLoadingPreview(true);
      setPreviewError(null);
      setPreviewBlobUrl(null);
      const blobUrl = await getFileBlobUrl(file._id);
      setPreviewBlobUrl(blobUrl);
    } catch (error) {
      console.error('Failed to open file preview:', error);
      setPreviewError('No se pudo cargar la vista previa del archivo.');
    } finally {
      setIsLoadingPreview(false);
    }
  };

  useEffect(() => {
    if (isViewerOpen) return;

    if (previewBlobUrl) {
      window.URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewError(null);
  }, [isViewerOpen, previewBlobUrl]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        window.URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Acciones</DropdownMenuLabel>
          {canPreview && (
            <DropdownMenuItem
              onClick={handleOpenPreview}
              disabled={isLoadingPreview}
            >
              <Eye /> {isLoadingPreview ? 'Abriendo archivo...' : 'Ver archivo'}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={handleDownload}>
            <Download /> Descargar archivo
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => copyValue(file._id)}>
            <Copy /> Copiar ID
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <FilePreviewDialog
        open={isViewerOpen}
        onOpenChange={setIsViewerOpen}
        fileName={file.originalName}
        mimeType={file.mimetype}
        previewBlobUrl={previewBlobUrl}
        isLoading={isLoadingPreview}
        errorMessage={previewError}
        onRetry={handleOpenPreview}
        onDownload={handleDownload}
      />
    </>
  );
}

export default function FilesTable() {
  const { data, isLoading } = useFiles();

  const columns: ColumnDef<IFile>[] = useMemo(
    () => [
      {
        accessorKey: 'originalName',
        header: 'Nombre',
        filterFn: fuzzyFilter,
        cell: ({ row }) => {
          const { originalName } = row.original;
          return (
            <div className="max-w-36 sm:max-w-64 md:max-w-xs truncate">
              {trimFileNameMiddle(originalName)}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: 'Acciones',
        cell: ({ row }) => {
          const file = row.original;
          return <FileRowActions file={file} />;
        },
      },
      {
        accessorKey: 'size',
        header: 'Tamaño de archivo',
        meta: { className: 'hidden sm:table-cell' }, // Oculto en móviles verticales
        cell: ({ row }) => {
          const { size } = row.original;
          return (
            <div className="whitespace-nowrap">{formatFileSize(size)}</div>
          );
        },
      },
      {
        accessorKey: 'createdAt',
        header: 'Subido el',
        meta: { className: 'hidden md:table-cell' }, // Oculto en móviles y tablets verticales
        cell: ({ row }) => {
          const { createdAt } = row.original;
          return (
            <div className="whitespace-nowrap">
              {format(createdAt, "d 'de' MMMM 'de' yyyy HH':'mm ", {
                locale: es,
              })}
            </div>
          );
        },
      },
      {
        accessorKey: 'owner',
        header: 'Propietario',
        // Se mantiene completamente visible en móviles junto a nombre y acciones
        cell: ({ row }) => {
          const { owner } = row.original;

          if (!owner)
            return (
              <div className="w-36 md:w-52 text-muted-foreground">Vacío</div>
            );

          return (
            <div className="w-36 md:w-52">
              <ProfileInfo
                size="sm"
                givenName={owner.givenName}
                familyName={owner.familyName}
                avatarUrl={owner.avatarUrl}
              />
            </div>
          );
        },
      },
    ],
    [],
  );

  return (
    <div className="max-w-7xl w-full p-1 space-y-8">
      {isLoading ? (
        <LoadingMessage message="Cargando archivos" />
      ) : (
        <DataTable
          data={data}
          columns={columns}
          searchColumnId="originalName"
          persistStateKey="files-table"
        />
      )}
      <DocumentFilesTable />
    </div>
  );
}