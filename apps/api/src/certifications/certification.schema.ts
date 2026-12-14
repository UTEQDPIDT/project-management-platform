import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose from 'mongoose';
import { CERTIFICATION_LEVELS, CertificationLevel } from '@repo/types';
import { User } from '../schemas/user.schema';
import { CertificationBatch } from './certification-batch.schema';

@Schema({ timestamps: true })
export class Certification {
  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: User.name, index: true })
  createdBy?: mongoose.Types.ObjectId;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: User.name,
    index: true,
  })
  advisor?: mongoose.Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: User.name })
  user?: mongoose.Types.ObjectId;

  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: CertificationBatch.name,
    index: true,
  })
  batch?: mongoose.Types.ObjectId;

  @Prop({ type: String, trim: true, lowercase: true, index: true })
  studentEmail?: string;

  @Prop({ type: String, trim: true })
  studentName?: string;

  @Prop({
    type: String,
    enum: ['requested', 'completed'],
    default: 'requested',
  })
  status: 'requested' | 'completed';

  @Prop({ type: String, required: true })
  academy: string;

  @Prop({ type: String, required: true })
  issuer: string;

  @Prop({ type: String, required: true })
  software: string;

  @Prop({ type: String, enum: CERTIFICATION_LEVELS, required: true })
  level: CertificationLevel;

  @Prop({ type: Date, required: true })
  issueDate: Date;

  @Prop({ type: Buffer, select: false })
  file?: Buffer;
}

export const CertificationSchema = SchemaFactory.createForClass(Certification);
