import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../schemas/user.schema';
import { Certification, CertificationSchema } from './certification.schema';
import {
  CertificationBatch,
  CertificationBatchSchema,
} from './certification-batch.schema';
import { CertificationsController } from './certifications.controller';
import { CertificationsService } from './certifications.service';
import {
  CertificationCatalog,
  CertificationCatalogSchema,
  CertificationCatalogSeed,
  CertificationCatalogSeedSchema,
} from './certification-catalog.schema';
import { CertificationCatalogController } from './certification-catalog.controller';
import { CertificationCatalogService } from './certification-catalog.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Certification.name, schema: CertificationSchema },
      { name: CertificationBatch.name, schema: CertificationBatchSchema },
      { name: User.name, schema: UserSchema },
      { name: CertificationCatalog.name, schema: CertificationCatalogSchema },
      {
        name: CertificationCatalogSeed.name,
        schema: CertificationCatalogSeedSchema,
      },
    ]),
  ],
  controllers: [CertificationsController, CertificationCatalogController],
  providers: [CertificationsService, CertificationCatalogService],
})
export class CertificationsModule {}
