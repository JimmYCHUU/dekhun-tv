import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import helmet from 'helmet';
import compression from 'compression';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Trust the reverse proxy (Cloudflare / nginx) so `req.ip` is the real
  // client address. Without this the throttler buckets every request in the
  // world into one counter keyed on the proxy's IP.
  app.set('trust proxy', 1);

  // Security headers. CSP is left to the frontend/edge — this covers the API
  // surface and, importantly, the statically-served /uploads directory.
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(compression());

  // Serve uploaded media as static files at /uploads
  // Must be registered BEFORE the global prefix so /uploads is not prefixed with /api
  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads',
    maxAge: '30d',
    immutable: true,
  });

  // Global API prefix — all routes start with /api
  app.setGlobalPrefix('api');

  // CORS — restrict to known origins (SRS §8.2)
  const allowedOrigins = [
    'http://localhost:3000',
    'http://frontend:3000',
    process.env.FRONTEND_URL,
  ].filter(Boolean) as string[];

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Global validation pipe — auto-validates DTOs via class-validator
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,           // Strip unknown properties
      forbidNonWhitelisted: true, // Throw on unknown properties
      transform: true,           // Auto-transform payloads to DTO instances
    }),
  );

  // Article bodies are TipTap JSON and can legitimately exceed Express's
  // 100kb default, which would otherwise surface as a bare 413.
  app.useBodyParser('json', { limit: '2mb' });
  app.useBodyParser('urlencoded', { limit: '2mb', extended: true });

  // Without this, PrismaService.onModuleDestroy and RedisService.onModuleDestroy
  // are never invoked on SIGTERM — both were written and neither ran.
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 4000;
  await app.listen(port);
  console.log(`🚀 Dekhun TV API running on http://localhost:${port}/api`);
}
bootstrap();
