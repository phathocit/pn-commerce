import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { Env } from 'config/env.config';
import { ZodValidationPipe } from 'nestjs-zod';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { setupSwagger } from 'config/swagger.config';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor';
import { requestIdMiddleware } from './common/middleware/request-id.middleware';
import { Logger } from '@nestjs/common';
import { PrismaService } from './infrastructure/database/prisma.service';
import { AdminAuditInterceptor } from './common/interceptors/admin-audit.interceptor';
import { Reflector } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Get ConfigService
  const configService = app.get<ConfigService<Env, true>>(ConfigService);

  const frontendUrl = configService.get('FRONTEND_URL', {
    infer: true,
  });
  const frontendOrigins = (
    configService.get('CORS_ORIGINS', { infer: true }) ?? frontendUrl
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const port = configService.get('PORT', {
    infer: true,
  });

  // Request ID
  app.use(requestIdMiddleware);

  // Personalized and state-changing API responses must never enter browser or proxy caches.
  app.use((request: Request, response: Response, next: NextFunction) => {
    const path = request.path;
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) ||
      request.headers.authorization ||
      request.headers.cookie ||
      request.headers['x-chat-session'] ||
      path === '/api/v1/orders/guest-lookup' ||
      path.startsWith('/api/v1/orders/guest-lookup/') ||
      path === '/api/v1/integrations/facebook/webhook'
    ) {
      response.setHeader('Cache-Control', 'private, no-store');
    }
    next();
  });

  // Middleware
  app.use(helmet());
  app.use(compression());
  app.use(cookieParser());

  // CORS
  app.enableCors({
    origin: frontendOrigins,
    credentials: true,
  });

  // Prefix
  app.setGlobalPrefix('api/v1');

  // Global Pipes,                                                            Interceptors
  app.useGlobalPipes(new ZodValidationPipe());
  app.useGlobalInterceptors(
    new RequestLoggingInterceptor(),
    new ResponseInterceptor(),
    new AdminAuditInterceptor(app.get(PrismaService), app.get(Reflector)),
  );

  // Non-production deployments can be public too; expose docs only by explicit opt-in.
  const swaggerEnabled = process.env.SWAGGER_ENABLED === 'true';
  if (swaggerEnabled) setupSwagger(app);

  await app.listen(port);

  const logger = new Logger('Bootstrap');

  logger.log(`Application running on port ${port}`);
  if (swaggerEnabled)
    logger.log(`Swagger: http://localhost:${port}/api/v1/docs`);
}

bootstrap().catch((error) => {
  console.error(
    'Application startup failed',
    error instanceof Error ? error.name : 'UnknownError',
  );
  process.exit(1);
});
