import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ImpactLevel, ProjectStatus, ProjectValidation} from '@repo/types';
import mongoose, { Document } from 'mongoose';
import { User } from './user.schema';
import { Team } from './team.schema';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ThemedImpactArea } from './themed-impact-area.schema';
import { PNDpriority } from './pnd-priority.schema.seed';
import { SustainabilityGoal } from './sustainability-goal.schema.seed';
import { DevelopmentLine } from './development-line.schema.seed';
import { DevelopmentLineSubcategory } from './development-line-subcategory.schema.seed';
import { Programa } from './project-programs.seed';

@Schema({ timestamps: true })
export class Project extends Document {
  @ApiProperty({
    description: 'Nombre del proyecto.',
  })
  @Prop({ required: true })
  name: string;

  @ApiProperty({
    description: 'Objetivo principal del proyecto.',
  })
  @Prop({ required: true, maxLength: 500 })
  objective: string;

  @ApiProperty({
    description: 'Nivel de maduración del Proyecto.',
  })
  @Prop({ required: true, min: 1, max: 9 })
  trlRating: number;

  @ApiPropertyOptional({
    description: 'Áreas de impacto del proyecto (referencia al catálogo).',
  })
  @Prop({
    type: [
      { type: mongoose.Schema.Types.ObjectId, ref: ThemedImpactArea.name },
    ],
  })
  impactAreas: ThemedImpactArea[];

  @ApiPropertyOptional({
    description: 'Prioridades Nacionales (referencia al catálogo).',
  })
  @Prop({
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: PNDpriority.name }],
  })
  prioritiesPND: PNDpriority[];

  @ApiPropertyOptional({
    description:
      'Objetivos sustentables a los que apunta el proyecto (referencia al catálogo).',
  })
  @Prop({
    type: [
      { type: mongoose.Schema.Types.ObjectId, ref: SustainabilityGoal.name },
    ],
  })
  sustainableObjectives: SustainabilityGoal[];

  @ApiPropertyOptional({
    description:
      'Lineas de innovación a las que se alinea el proyecto (referencia al catálogo).',
  })
  @Prop({
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: DevelopmentLine.name }],
    validate: {
      validator: (value: unknown[]) => value.length <= 1,
      message: 'Un proyecto solo puede tener una línea de innovación.',
    },
  })
  innovationLines: DevelopmentLine[];

  @ApiPropertyOptional({
    description:
      'Subcategorías de la línea de innovación del proyecto (máximo 2).',
  })
  @Prop({
    type: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: DevelopmentLineSubcategory.name,
      },
    ],
    default: [],
    validate: {
      validator: (value: unknown[]) => value.length <= 2,
      message: 'Un proyecto puede tener máximo 2 subcategorías de innovación.',
    },
  })
  innovationLinesSubcategories: DevelopmentLineSubcategory[];

  @ApiPropertyOptional({
    description: 'Organización a la que le pertenece el proyecto.',
  })
  @Prop({})
  organization?: string;

  @ApiProperty({
    description: 'Niveles de impacto del proyecto.',
  })
  @Prop({
    required: true,
    type: String,
    enum: Object.values(ImpactLevel),
    default: ImpactLevel.LOCAL,
  })
  impactLevel: ImpactLevel;

  @ApiProperty({
    description: 'Dueño del proyecto.',
  })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true })
  owner: User;

  @ApiPropertyOptional({ description: 'Usuario designado como líder del proyecto.', nullable: true })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User' })
  leader?: mongoose.Types.ObjectId | null;

  @ApiPropertyOptional({
    description: 'Equipo que trabaja en el proyecto.',
  })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Team', index: true })
  team?: Team;

  @Prop({ type: [mongoose.Schema.Types.ObjectId], default: [] })
  excludedTeamMemberships: mongoose.Types.ObjectId[];

  @Prop({ type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] })
  individualParticipants: User[];

  @ApiPropertyOptional({
    description: 'Otros proyectos relacionados o previos al proyecto.',
  })
  @Prop({ type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Project' }] })
  relatedProjects?: Project[];

  @ApiProperty({
    description: 'Quien actualiza el proyecto por ultima ocasion.',
  })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true })
  updatedBy: User;

  @ApiPropertyOptional({
    description: 'Fecha de inicio del proyecto, esta será el inicio del plazo.',
  })
  @Prop()
  startDate: Date;

  @ApiPropertyOptional({
    description: 'Fecha final de vencimiento del proyecto',
  })
  @Prop()
  endDate: Date;

  @ApiProperty({
    description: 'Estado actual del proyecto.',
  })
  @Prop({
    required: true,
    type: String,
    enum: Object.values(ProjectStatus),
    default: ProjectStatus.PENDING,
  })
  status: ProjectStatus;

  @ApiProperty({ description: 'Porcentaje de actividades completadas.' })
  @Prop({ type: Number, default: 0, min: 0, max: 100 })
  completionPercentage: number;

  @Prop({ type: Number })
  progressRevision?: number;

  @ApiProperty({
    description: 'Programa al que pertenece el proyecto.',
  })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'Programa', index: true })
  program: Programa;

  @ApiPropertyOptional({
    description: 'Es proyecto Financiado',
  })
  @Prop({ default: false })
  isFunded?: boolean;

  //Validaciones de Cierre de Proyecto
  @ApiProperty({
    description: 'Estado secuencial del flujo de validación del proyecto.',
    enum: Object.values(ProjectValidation)
  })
  @Prop({
    type: String,
    enum: Object.values(ProjectValidation),
    default: ProjectValidation.UNDER_REVIEW,
  })
  validationStatus?: ProjectValidation | null;

  @ApiPropertyOptional({
    description: 'Usuario administrativo que aplicó la primera validación.',
  })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null })
  firstValidatedBy?: User | mongoose.Types.ObjectId | null;

  @ApiPropertyOptional({
    description: 'Cuenta única o superadministrador que cerró definitivamente el proyecto.',
  })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null })
  closedBy?: User | mongoose.Types.ObjectId | null;

  @ApiPropertyOptional({
    description: 'Indica si el proyecto está oculto para los demás usuarios.',
    default: false,
  })
  @Prop({ type: Boolean, default: false })
  isHidden?: boolean;

  @ApiPropertyOptional({
    description: 'Usuario con permiso de cierre de proyectos que ocultó el proyecto.',
  })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null })
  hiddenBy?: User | mongoose.Types.ObjectId | null;
}

export const ProjectSchema = SchemaFactory.createForClass(Project);
