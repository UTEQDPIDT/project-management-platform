import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose from 'mongoose';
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

  @Prop({ type: String, enum: CERTIFICATION_ACADEMIES, required: true })
  academy: CertificationAcademy;

  @Prop({ type: String, enum: CERTIFICATION_ISSUERS, required: true })
  issuer: CertificationIssuer;

  @Prop({ type: String, enum: CERTIFICATION_SOFTWARE, required: true })
  software: CertificationSoftware;

  @Prop({ type: String, enum: CERTIFICATION_LEVELS, required: true })
  level: CertificationLevel;

  @Prop({ type: Date, required: true })
  issueDate: Date;

  @Prop({ type: Buffer, required: true, select: false })
  file: Buffer;
}

export const CertificationSchema = SchemaFactory.createForClass(Certification);
