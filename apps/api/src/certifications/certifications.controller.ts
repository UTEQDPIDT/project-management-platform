import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@repo/types';
import { Response } from 'express';
import { FileValidationPipe } from '../common/pipes';
import { CertificationsService } from './certifications.service';
import { CreateCertificationDto } from './create-certification.dto';

type AuthenticatedRequest = { user: { id: string; role: UserRole } };
const MAX_FILE_SIZE = 5 * 1024 * 1024;

@ApiTags('certifications')
@Controller('certifications')
export class CertificationsController {
  constructor(private readonly service: CertificationsService) {}

  @Post()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    // Multer reports the limit as reached at exactly fileSize.
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE + 1 } }),
  )
  create(
    @Body() dto: CreateCertificationDto,
    @UploadedFile(new FileValidationPipe(MAX_FILE_SIZE, ['application/pdf']))
    file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.create(dto, file, req.user.id);
  }

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.service.findAll(req.user.id, req.user.role);
  }

  @Get(':id/file')
  async download(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const file = await this.service.getFile(id, req.user.id, req.user.role);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="certificado.pdf"',
      'Content-Length': file.length.toString(),
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(file);
  }
}
