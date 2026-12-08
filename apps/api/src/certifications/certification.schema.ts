import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose from 'mongoose';
import { CERTIFICATION_LEVELS, CertificationLevel } from '@repo/types';
import { User } from '../schemas/user.schema';

@Schema({ timestamps: true })
export class Certification {
  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: User.name,
    required: true,
    index: true,
  })
  user: mongoose.Types.ObjectId;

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

  @Prop({ type: Buffer, required: true, select: false })
  file: Buffer;
}

export const CertificationSchema = SchemaFactory.createForClass(Certification);
