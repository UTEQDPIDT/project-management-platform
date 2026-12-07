import { IsDateString, IsIn, Matches } from 'class-validator';
import {
  CERTIFICATION_ACADEMIES,
  CERTIFICATION_ISSUERS,
  CERTIFICATION_LEVELS,
  CERTIFICATION_SOFTWARE,
  CertificationAcademy,
  CertificationIssuer,
  CertificationLevel,
  CertificationSoftware,
} from '@repo/types';

export class CreateCertificationDto {
  @IsIn(CERTIFICATION_ACADEMIES)
  academy: CertificationAcademy;

  @IsIn(CERTIFICATION_ISSUERS)
  issuer: CertificationIssuer;

  @IsIn(CERTIFICATION_SOFTWARE)
  software: CertificationSoftware;

  @IsIn(CERTIFICATION_LEVELS)
  level: CertificationLevel;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  issueDate: string;
}
