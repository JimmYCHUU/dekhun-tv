import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

/**
 * Auth Integration E2E Tests
 *
 * These tests require running database services (PostgreSQL, Redis).
 * They test the full request lifecycle including guards and RBAC.
 *
 * Run with: npm run test:e2e
 *
 * NOTE: In CI, these are skipped if DATABASE_URL is not available.
 * The conditional skip ensures the test suite still passes.
 */
const hasDatabase = !!process.env.DATABASE_URL;

const describeIf = (condition: boolean) =>
  condition ? describe : describe.skip;

describeIf(hasDatabase)('Auth Integration (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  describe('POST /api/auth/login', () => {
    it('should return 401 for wrong password', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'test@dekhun.tv', password: 'WrongPassword123!' })
        .expect(401);

      expect(response.body.message).toBeDefined();
    });

    it('should return 401 for non-existent email', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'ghost@dekhun.tv', password: 'SomePass123!' })
        .expect(401);
    });
  });

  describe('Protected routes without JWT', () => {
    it('GET /api/admin/articles should return 401 without JWT', async () => {
      await request(app.getHttpServer())
        .get('/api/admin/articles')
        .expect(401);
    });

    it('POST /api/admin/articles should return 401 without JWT', async () => {
      await request(app.getHttpServer())
        .post('/api/admin/articles')
        .send({ titleBn: 'Test' })
        .expect(401);
    });
  });

  describe('Public routes (no auth required)', () => {
    it('GET /api/articles should return 200', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/articles')
        .expect(200);

      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('error', null);
      expect(response.body).toHaveProperty('meta');
    });

    it('GET /api/articles/breaking should return 200', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/articles/breaking')
        .expect(200);

      expect(response.body.data).toBeInstanceOf(Array);
    });

    it('GET /api/articles/most-read should return 200', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/articles/most-read')
        .expect(200);

      expect(response.body.data).toBeInstanceOf(Array);
    });
  });

  describe('POST /api/auth/forgot-password', () => {
    it('should return 200 with generic message for any email', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/auth/forgot-password')
        .send({ email: 'anyone@dekhun.tv' })
        .expect(200);

      expect(response.body.data.message).toContain('OTP');
    });
  });

  describe('POST /api/auth/reset-password', () => {
    it('should return 400 for invalid OTP', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/reset-password')
        .send({
          email: 'test@dekhun.tv',
          otp: '000000',
          newPassword: 'NewPass123!',
        })
        .expect(400);
    });
  });
});
