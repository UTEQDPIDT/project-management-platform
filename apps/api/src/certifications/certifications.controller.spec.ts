import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { UserRole } from '@repo/types';
import request from 'supertest';
import { App } from 'supertest/types';
import { CertificationsController } from './certifications.controller';
import { CertificationsService } from './certifications.service';

describe('CertificationsController multipart requests', () => {
  let app: INestApplication<App>;
  const service = {
    create: jest.fn().mockResolvedValue({ _id: 'cert-id' }),
    findAllForValidation: jest.fn().mockResolvedValue([]),
    setValidation: jest.fn().mockResolvedValue({ _id: 'cert-id' }),
    getFileForValidation: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.4')),
  };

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
      .field('issueDate', '2024-02-29')
      .field('studentName', 'Ana')
      .field('studentEmail', 'ana@uteq.edu.mx');
  }

  it('accepts a request without a PDF and passes authenticated identity and role', async () => {
    await form().expect(201);
    expect(service.create).toHaveBeenCalledWith(
      expect.objectContaining({ studentEmail: 'ana@uteq.edu.mx' }),
      undefined,
      'authenticated-user',
      UserRole.USER,
    );
  });

  it('accepts a PDF and rejects forged ownership and oversized files', async () => {
    await form()
      .attach('file', Buffer.from('%PDF-1.4'), 'certificate.pdf')
      .expect(201);
    expect(service.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ mimetype: 'application/pdf' }),
      'authenticated-user',
      UserRole.USER,
    );
    service.create.mockClear();
    await form().field('advisor', 'someone-else').expect(400);
    await form().field('validationStatus', 'VALIDATED').expect(400);
    await form()
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1), 'certificate.pdf')
      .expect(413);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('passes the authenticated user to the review queue, file and validation actions', async () => {
    await request(app.getHttpServer())
      .get('/certifications/validation')
      .expect(200);
    expect(service.findAllForValidation).toHaveBeenCalledWith(
      'authenticated-user',
    );
    await request(app.getHttpServer())
      .get('/certifications/validation/cert-id/file')
      .expect(200)
      .expect('Content-Type', /application\/pdf/);
    expect(service.getFileForValidation).toHaveBeenCalledWith(
      'cert-id',
      'authenticated-user',
    );
    await request(app.getHttpServer())
      .post('/certifications/cert-id/validate')
      .expect(201);
    expect(service.setValidation).toHaveBeenLastCalledWith(
      'cert-id',
      'authenticated-user',
      true,
    );
    await request(app.getHttpServer())
      .post('/certifications/cert-id/cancel-validation')
      .expect(201);
    expect(service.setValidation).toHaveBeenLastCalledWith(
      'cert-id',
      'authenticated-user',
      false,
    );
  });
});
