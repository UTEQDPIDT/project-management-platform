import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export const CERTIFICATION_CATALOG_KINDS = [
  'academies',
  'issuers',
  'software',
] as const;
export type CertificationCatalogKind =
  (typeof CERTIFICATION_CATALOG_KINDS)[number];

@Schema({ timestamps: true })
export class CertificationCatalog {
  @Prop({ type: String, enum: CERTIFICATION_CATALOG_KINDS, required: true })
  kind: CertificationCatalogKind;

  @Prop({ type: String, required: true, maxlength: 200 })
  name: string;
}

export const CertificationCatalogSchema =
  SchemaFactory.createForClass(CertificationCatalog);
CertificationCatalogSchema.index({ kind: 1, name: 1 }, { unique: true });

@Schema()
export class CertificationCatalogSeed {
  @Prop({ type: String, required: true })
  _id: string;
}
export const CertificationCatalogSeedSchema = SchemaFactory.createForClass(
  CertificationCatalogSeed,
);
