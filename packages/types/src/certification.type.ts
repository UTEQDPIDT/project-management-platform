export const CERTIFICATION_ACADEMIES = ['Siemens', 'Checkpoint'] as const;
export const CERTIFICATION_ISSUERS = ['PLM del Norte', 'Xcelerator'] as const;
export const CERTIFICATION_SOFTWARE = ['Solid Edge', 'Tecnomatix'] as const;
export const CERTIFICATION_LEVELS = ['1', '2', '3'] as const;

export type CertificationAcademy = (typeof CERTIFICATION_ACADEMIES)[number];
export type CertificationIssuer = (typeof CERTIFICATION_ISSUERS)[number];
export type CertificationSoftware = (typeof CERTIFICATION_SOFTWARE)[number];
export type CertificationLevel = (typeof CERTIFICATION_LEVELS)[number];

export interface CertificationRecord {
  _id: string;
  user: {
    _id: string;
    givenName: string;
    familyName: string;
    type: string;
  } | null;
  academy: CertificationAcademy;
  issuer: CertificationIssuer;
  software: CertificationSoftware;
  level: CertificationLevel;
  issueDate: string;
}
