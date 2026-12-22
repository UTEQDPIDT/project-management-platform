import { IsMongoId, IsString, Matches, MaxLength, IsEnum, IsOptional, IsNumber, IsBoolean, IsInt, IsIn, ValidateIf, Min, Max } from 'class-validator';
import { DashboardPeriod, RecognitionType } from '@repo/types';

export class CreateRecognitionDto {
  @IsMongoId()
  userId: string;

  @ValidateIf((dto: CreateRecognitionDto) => dto.recognitionType !== RecognitionType.ASESORIA_CERTIFICACIONES)
  @IsMongoId()
  projectId?: string;

  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9-]+$/)
  folio: string;

  @IsEnum(RecognitionType)
  @IsOptional()
  recognitionType?: RecognitionType;

  @ValidateIf((dto: CreateRecognitionDto) => dto.recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES)
  @IsIn(['annual', 'term'])
  periodicity?: 'annual' | 'term';

  @ValidateIf((dto: CreateRecognitionDto) => dto.recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES)
  @IsInt()
  @Min(1900)
  @Max(9999)
  periodYear?: number;

  @ValidateIf((dto: CreateRecognitionDto) => dto.recognitionType === RecognitionType.ASESORIA_CERTIFICACIONES && dto.periodicity === 'term')
  @IsEnum(DashboardPeriod)
  period?: DashboardPeriod;

  @IsOptional()
  @IsBoolean()
  includeStudents?: boolean;

  @IsOptional()
  @IsBoolean()
  includeRequested?: boolean;

  @IsBoolean()
  @IsOptional()
  useTeamRoles?: boolean;

  @IsString()
  @MaxLength(200)
  @IsOptional()
  customUserName?: string;

  @IsNumber()
  @Min(1)
  @Max(12)
  @IsOptional()
  customHours?: number;
}

export class UpdateRecognitionDto {
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9-]+$/)
  @IsOptional()
  folio?: string;

  @IsEnum(RecognitionType)
  @IsOptional()
  recognitionType?: RecognitionType;

  @IsOptional()
  @IsIn(['annual', 'term'])
  periodicity?: 'annual' | 'term';

  @IsOptional()
  @IsInt()
  @Min(1900)
  @Max(9999)
  periodYear?: number;

  @IsOptional()
  @IsEnum(DashboardPeriod)
  period?: DashboardPeriod;

  @IsOptional()
  @IsBoolean()
  includeStudents?: boolean;

  @IsOptional()
  @IsBoolean()
  includeRequested?: boolean;

  @IsBoolean()
  @IsOptional()
  useTeamRoles?: boolean;

  @IsString()
  @MaxLength(200)
  @IsOptional()
  customUserName?: string;

  @IsNumber()
  @Min(1)
  @Max(12)
  @IsOptional()
  customHours?: number;
}

