import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { CERTIFICATION_LEVELS, CertificationLevel } from '@repo/types';

export class CreateCertificationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  academy: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  issuer: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  software: string;

  @IsIn(CERTIFICATION_LEVELS)
  level: CertificationLevel;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  issueDate: string;
}
