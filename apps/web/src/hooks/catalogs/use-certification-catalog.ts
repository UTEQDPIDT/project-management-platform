import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/axios';

export type CertificationCatalogKind = 'academies' | 'issuers' | 'software';
type CertificationCatalogItem = { _id: string; name: string };

export function useCertificationCatalog(
  kind: CertificationCatalogKind,
  enabled = true,
) {
  const endpoint = `certification/${kind}`;
  return useQuery({
    queryKey: [endpoint],
    queryFn: async () =>
      (await api.get<CertificationCatalogItem[]>(`/catalogs/${endpoint}`)).data,
    enabled,
  });
}
