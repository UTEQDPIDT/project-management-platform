import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  CERTIFICATION_ACADEMIES,
  CERTIFICATION_ISSUERS,
  CERTIFICATION_SOFTWARE,
} from '@repo/types';
import { Connection, Model, Types } from 'mongoose';
import {
  CertificationCatalog,
  CertificationCatalogKind,
  CertificationCatalogSeed,
  CERTIFICATION_CATALOG_KINDS,
} from './certification-catalog.schema';

@Injectable()
export class CertificationCatalogService implements OnModuleInit {
  constructor(
    @InjectModel(CertificationCatalog.name)
    private readonly catalogs: Model<CertificationCatalog>,
    @InjectModel(CertificationCatalogSeed.name)
    private readonly seeds: Model<CertificationCatalogSeed>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async onModuleInit() {
    await Promise.all([this.catalogs.init(), this.seeds.init()]);
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        if (
          await this.seeds
            .exists({ _id: 'initial-certification-catalogs' })
            .session(session)
        )
          return;
        await this.seeds.create([{ _id: 'initial-certification-catalogs' }], {
          session,
        });
        const defaults = [
          ...CERTIFICATION_ACADEMIES.map((name) => ({
            kind: 'academies',
            name,
          })),
          ...CERTIFICATION_ISSUERS.map((name) => ({ kind: 'issuers', name })),
          ...CERTIFICATION_SOFTWARE.map((name) => ({ kind: 'software', name })),
        ];
        await this.catalogs.insertMany(defaults, { session });
      });
    } catch (error) {
      if (
        typeof error !== 'object' ||
        error === null ||
        !('code' in error) ||
        error.code !== 11000 ||
        !(await this.seeds.exists({ _id: 'initial-certification-catalogs' }))
      ) {
        throw error;
      }
    } finally {
      await session.endSession();
    }
  }

  private kind(value: string): CertificationCatalogKind {
    const kind = CERTIFICATION_CATALOG_KINDS.find((item) => item === value);
    if (!kind) {
      throw new NotFoundException('Catálogo no encontrado.');
    }
    return kind;
  }

  private name(value: unknown): string {
    if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.trim().length > 200
    ) {
      throw new BadRequestException(
        'El valor debe tener entre 1 y 200 caracteres.',
      );
    }
    return value.trim();
  }

  private duplicate(error: unknown): never {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    ) {
      throw new ConflictException('El valor ya existe en este catálogo.');
    }
    throw error;
  }

  list(kind: string) {
    return this.catalogs
      .find({ kind: this.kind(kind) })
      .sort({ name: 1 })
      .exec();
  }

  async create(kind: string, value: unknown) {
    try {
      return await this.catalogs.create({
        kind: this.kind(kind),
        name: this.name(value),
      });
    } catch (error) {
      this.duplicate(error);
    }
  }

  async update(kind: string, id: string, value: unknown) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Identificador inválido.');
    try {
      const item = await this.catalogs
        .findOneAndUpdate(
          { _id: id, kind: this.kind(kind) },
          { name: this.name(value) },
          { new: true, runValidators: true },
        )
        .exec();
      if (!item) throw new NotFoundException('Elemento no encontrado.');
      return item;
    } catch (error) {
      this.duplicate(error);
    }
  }

  async remove(kind: string, id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new BadRequestException('Identificador inválido.');
    const item = await this.catalogs
      .findOneAndDelete({ _id: id, kind: this.kind(kind) })
      .exec();
    if (!item) throw new NotFoundException('Elemento no encontrado.');
    return item;
  }

  async validateSelections(academy: string, issuer: string, software: string) {
    const checks: [CertificationCatalogKind, string][] = [
      ['academies', academy],
      ['issuers', issuer],
      ['software', software],
    ];
    const found = await Promise.all(
      checks.map(([kind, name]) => this.catalogs.exists({ kind, name })),
    );
    if (found.some((item) => !item)) {
      throw new BadRequestException(
        'Selecciona valores disponibles en los catálogos de certificaciones.',
      );
    }
  }
}
