import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import mongoose from 'mongoose';
import { User } from '../schemas/user.schema';
import { Division } from '../schemas/division.schema.seed';
import { EducationalProgram } from '../schemas/educational-program.schema.seed';

@Schema({ timestamps: true })
export class CertificationBatch {
  @Prop({
    type: mongoose.Schema.Types.ObjectId,
    ref: User.name,
    required: true,
  })
  createdBy: mongoose.Types.ObjectId;

  @Prop({ type: String, required: true })
  academy: string;

  @Prop({ type: String, required: true })
  issuer: string;

  @Prop({ type: Date, required: true })
  issueDate: Date;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: Division.name })
  division?: mongoose.Types.ObjectId;

  @Prop({ type: mongoose.Schema.Types.ObjectId, ref: EducationalProgram.name })
  educationalProgram?: mongoose.Types.ObjectId;

  @Prop({ type: String, required: true })
  software: string;

  @Prop({ type: String, required: true })
  group: string;
}

export const CertificationBatchSchema =
  SchemaFactory.createForClass(CertificationBatch);
