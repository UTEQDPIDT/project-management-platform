import { Schema, Prop, SchemaFactory } from '@nestjs/mongoose';
import mongoose, { Document } from 'mongoose';
import { User } from './user.schema';
import { ApiProperty } from '@nestjs/swagger';
import { Product } from './product.schema';
import { EventScope, EventType, ProjectValidation } from '@repo/types';

@Schema({ timestamps: true })
export class Event extends Document {
  @ApiProperty({ description: 'Nombre del evento' })
  @Prop({ required: true })
  name: string;

  @ApiProperty({ description: 'Resumen del evento', maxLength: 500 })
  @Prop({ required: true, maxLength: 500 })
  summary: string;

  @ApiProperty({ description: 'Fecha de inicio del evento' })
  @Prop({ required: true })
  startDate: Date;

  @ApiProperty({ description: 'Fecha de término evento' })
  @Prop()
  endDate?: Date;

  @ApiProperty({ description: 'Usuario que creo el evento' })
  @Prop({ required: true, type: mongoose.Schema.Types.ObjectId, ref: 'User' })
  createdBy: User;

  @ApiProperty({ description: 'Usuario que actualizo el evento' })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User' })
  updatedBy: User;

  @ApiProperty({ description: 'Organización que realiza el evento' })
  @Prop({ required: true })
  organization: string;

  @ApiProperty({ description: 'Ubicación del evento' })
  @Prop({ required: true })
  location: string;

  @ApiProperty({ description: 'Alcance del evento', enum: EventScope })
  @Prop({ type: String, enum: Object.values(EventScope), required: true })
  eventScope: EventScope;

  @ApiProperty({ description: 'Tipo de evento', enum: EventType, required: false })
  @Prop({ type: String, enum: Object.values(EventType) })
  eventType?: EventType;

  @ApiProperty({ description: 'Lista de usuarios del comité organizador del evento' })
  @Prop({ type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }] })
  participants: User[];

  @ApiProperty({ description: 'Productos del evento' })
  @Prop({ type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }] })
  products?: Product[];

  @ApiProperty({ description: 'Indica si el evento es privado' })
  @Prop({ default: false })
  isPrivate: boolean;

  @ApiProperty({ description: 'Indica si el evento acepta productos' })
  @Prop({ default: false })
  acceptsProducts: boolean;

  @ApiProperty({
    description: 'Estado de validación del evento.',
    enum: Object.values(ProjectValidation),
  })
  @Prop({
    type: String,
    enum: Object.values(ProjectValidation),
    default: ProjectValidation.UNDER_REVIEW,
  })
  validationStatus: ProjectValidation;

  @ApiProperty({ description: 'Usuario que realizó la primera validación.' })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null })
  firstValidatedBy?: User | mongoose.Types.ObjectId | null;

  @ApiProperty({ description: 'Usuario que realizó la validación final.' })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null })
  closedBy?: User | mongoose.Types.ObjectId | null;

  @ApiProperty({ description: 'Asistencia del evento' })
  @Prop({
    type: {
      totalParticipants: { type: Number, default: 0 },
      men: { type: Number, default: 0 },
      women: { type: Number, default: 0 },
    },
    default: undefined,
  })
  attendance?: {
    totalParticipants: number;
    men: number;
    women: number;
  };

  @ApiProperty({ description: 'Indica si el evento está oculto para los demás usuarios' })
  @Prop({ type: Boolean, default: false })
  isHidden?: boolean;

  @ApiProperty({ description: 'Usuario con permiso de cierre de proyectos que ocultó el evento' })
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null })
  hiddenBy?: User | mongoose.Types.ObjectId | null;
}

export const EventSchema = SchemaFactory.createForClass(Event);
