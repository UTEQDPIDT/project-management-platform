import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { UserRole } from '@repo/types';
import { CertificationCatalogService } from './certification-catalog.service';

type AuthenticatedRequest = { user: { role: UserRole } };

@Controller('catalogs/certification')
export class CertificationCatalogController {
  constructor(private readonly catalogs: CertificationCatalogService) {}

  private ensureAdmin(req: AuthenticatedRequest) {
    if (req.user.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Solo los administradores pueden modificar catálogos globales.',
      );
    }
  }

  @Get(':kind')
  list(@Param('kind') kind: string) {
    return this.catalogs.list(kind);
  }

  @Post(':kind')
  create(
    @Param('kind') kind: string,
    @Body('value') value: string,
    @Req() req: AuthenticatedRequest,
  ) {
    this.ensureAdmin(req);
    return this.catalogs.create(kind, value);
  }

  @Patch(':kind/:id')
  update(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body('value') value: string,
    @Req() req: AuthenticatedRequest,
  ) {
    this.ensureAdmin(req);
    return this.catalogs.update(kind, id, value);
  }

  @Delete(':kind/:id')
  remove(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    this.ensureAdmin(req);
    return this.catalogs.remove(kind, id);
  }
}
