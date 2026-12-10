import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsEmail,
  IsMongoId,
  Matches,
  MaxLength,
} from 'class-validator';
import { CERTIFICATION_LEVELS, CertificationLevel } from '@repo/types';

export class CreateCertificationDto {
  @IsOptional()
  @IsMongoId()
  advisorId?: string;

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

export class IndividualCertificationDto extends CreateCertificationDto {
  @IsEmail()
  @MaxLength(200)
  studentEmail: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  studentName: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  group?: string;
}

export class BatchCertificationDto extends CreateCertificationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  group: string;
}
