import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@repo/types';
import request from 'supertest';
import { App } from 'supertest/types';
import { CertificationsController } from './certifications.controller';
import { CertificationsService } from './certifications.service';

describe('CertificationsController multipart requests', () => {
  let app: INestApplication<App>;
  const service = { create: jest.fn().mockResolvedValue({ _id: 'cert-id' }) };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [CertificationsController],
      providers: [{ provide: CertificationsService, useValue: service }],
    }).compile();
    app = module.createNestApplication();
    app.use((req, _res, next) => {
      req.user = { id: 'authenticated-user', role: UserRole.USER };
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => service.create.mockClear());

  function form() {
    return request(app.getHttpServer())
      .post('/certifications')
      .field('academy', 'Siemens')
      .field('issuer', 'PLM del Norte')
      .field('software', 'Solid Edge')
      .field('level', '1')
      .field('issueDate', '2024-02-29');
  }

  it('accepts a multipart PDF and uses the authenticated owner', async () => {
    await form()
      .attach('file', Buffer.from('%PDF-1.4'), 'certificate.pdf')
      .expect(201);
    expect(service.create).toHaveBeenCalledWith(
      expect.objectContaining({ academy: 'Siemens', issueDate: '2024-02-29' }),
      expect.objectContaining({ mimetype: 'application/pdf' }),
      'authenticated-user',
    );
  });

  it('accepts a PDF exactly at the 5 MiB limit', async () => {
    const file = Buffer.alloc(5 * 1024 * 1024);
    file.write('%PDF-1.4');
    await form().attach('file', file, 'certificate.pdf').expect(201);
    expect(service.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ size: 5 * 1024 * 1024 }),
      'authenticated-user',
    );
  });

  it('rejects missing files, unexpected owner fields, and oversized uploads', async () => {
    await form().expect(400);
    await form()
      .field('user', 'someone-else')
      .attach('file', Buffer.from('%PDF-1.4'), 'certificate.pdf')
      .expect(400);
    await form()
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'certificate.pdf')
      .expect(413);
    expect(service.create).not.toHaveBeenCalled();
  });
});
