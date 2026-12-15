export const CERTIFICATION_ACADEMIES = ['Siemens', 'Checkpoint'] as const;
export const CERTIFICATION_ISSUERS = ['PLM del Norte', 'Xcelerator'] as const;
export const CERTIFICATION_SOFTWARE = ['Solid Edge', 'Tecnomatix'] as const;
export const CERTIFICATION_LEVELS = ['1', '2', '3'] as const;

export type CertificationLevel = (typeof CERTIFICATION_LEVELS)[number];

export enum CertificationValidation {
  UNDER_REVIEW = 'UNDER_REVIEW',
  VALIDATED = 'VALIDATED',
}

export function certificationToday(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export interface CertificationRecord {
  _id: string;
  createdBy?: string;
  createdAt?: string;
  advisor: {
    _id: string;
    givenName: string;
    familyName: string;
    type: string;
  } | null;
  studentEmail: string;
  studentName: string;
  status: 'requested' | 'completed';
  validationStatus: CertificationValidation;
  batch?: { _id: string; group: string } | null;
  academy: string;
  issuer: string;
  software: string;
  level: CertificationLevel;
  issueDate: string;
}
