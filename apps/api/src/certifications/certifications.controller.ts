import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@repo/types';
import type { Response } from 'express';
import { FileValidationPipe } from '../common/pipes';
import { CertificationsService } from './certifications.service';
import {
  BatchCertificationDto,
  IndividualCertificationDto,
} from './create-certification.dto';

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
    @Body() dto: IndividualCertificationDto,
    @UploadedFile(
      new FileValidationPipe(MAX_FILE_SIZE, ['application/pdf'], false),
    )
    file: Express.Multer.File | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.create(dto, file, req.user.id, req.user.role);
  }

  @Post('batches')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE + 1 } }),
  )
  createBatch(
    @Body() dto: BatchCertificationDto,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.createBatch(dto, file, req.user.id, req.user.role);
  }

  @Post('batches/:id/files')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FilesInterceptor('files', 50, { limits: { fileSize: MAX_FILE_SIZE + 1 } }),
  )
  uploadBatchFiles(
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.uploadBatchFiles(id, files, req.user.id, req.user.role);
  }

  @Patch(':id')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE + 1 } }),
  )
  update(
    @Param('id') id: string,
    @Body() dto: IndividualCertificationDto,
    @UploadedFile(
      new FileValidationPipe(MAX_FILE_SIZE, ['application/pdf'], false),
    )
    file: Express.Multer.File | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.update(id, dto, file, req.user.id, req.user.role);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.service.remove(id, req.user.id, req.user.role);
  }

  @Get()
  findAll(@Req() req: AuthenticatedRequest) {
    return this.service.findAll(req.user.id, req.user.role);
  }

  @Get('validation')
  findAllForValidation(@Req() req: AuthenticatedRequest) {
    return this.service.findAllForValidation(req.user.id);
  }

  @Post(':id/validate')
  validate(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.service.setValidation(id, req.user.id, true);
  }

  @Post(':id/cancel-validation')
  cancelValidation(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.service.setValidation(id, req.user.id, false);
  }

  @Get('validation/:id/file')
  async validationFile(
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const file = await this.service.getFileForValidation(id, req.user.id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="certificado.pdf"',
      'Content-Length': file.length.toString(),
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(file);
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
