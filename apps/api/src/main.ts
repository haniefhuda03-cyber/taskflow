import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  app.use((request: Request, _response: Response, next: NextFunction) => {
    const remoteAddress = request.socket.remoteAddress;
    if (remoteAddress) {
      request.headers['x-forwarded-for'] = remoteAddress;
    }
    next();
  });
  app.enableCors({
    origin: env.corsOrigins,
    credentials: true,
  });
  app.use(helmet());
  await app.listen(env.port);
}

void bootstrap();
