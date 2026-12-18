import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import type { Request, Response, NextFunction } from 'express';
import { pinoHttp } from 'pino-http';
import type { DestinationStream } from 'pino';
import { env } from '../config/env.js';
import { requestLogFields } from './request-log-fields.js';

export function configureHttpApp(
  app: INestApplication,
  authLogStream: DestinationStream = process.stdout,
): void {
  const expressApp = app.getHttpAdapter().getInstance();
  if (env.trustProxy !== 'false') {
    expressApp.set('trust proxy', env.trustProxy === 'true' ? true : env.trustProxy);
  }
  expressApp.use((request: Request, _response: Response, next: NextFunction) => {
    request.headers['x-forwarded-for'] = request.ip ?? request.socket.remoteAddress ?? '';
    next();
  });
  expressApp.use(
    '/api/v1/auth',
    pinoHttp<Request, Response>(
      {
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
            'res.headers["set-auth-token"]',
            'req.body.password',
            'req.body.token',
            'password',
            'token',
          ],
          censor: '[REDACTED]',
        },
        genReqId: (request, response) => {
          const suppliedId = request.headers['x-request-id'];
          const requestId =
            typeof suppliedId === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(suppliedId)
              ? suppliedId
              : crypto.randomUUID();
          response.setHeader('X-Request-ID', requestId);
          return requestId;
        },
        customProps: (request) => ({
          requestId: request.id,
          method: request.method,
          path: request.originalUrl,
        }),
        customSuccessObject: (request, response, value) => ({
          ...value,
          ...requestLogFields(request, response, value.responseTime),
        }),
        customErrorObject: (request, response, _error, value) => ({
          ...value,
          ...requestLogFields(request, response, value.responseTime),
        }),
      },
      authLogStream,
    ),
  );
  expressApp.use(
    '/api/v1/auth',
    (request: Request, response: Response, next: NextFunction) => {
      const path = request.originalUrl.split('?')[0];
      if (path !== '/api/v1/auth/sign-in/email' && path !== '/api/v1/auth/sign-up/email') {
        next();
        return;
      }
      const writeHead = response.writeHead.bind(response);
      response.writeHead = ((...args: Parameters<Response['writeHead']>) => {
        if (response.statusCode === 429) {
          const retryAfter = Number(response.getHeader('X-Retry-After')) || 60;
          response.setHeader('Retry-After', String(retryAfter));
          response.setHeader('X-RateLimit-Limit', '10');
          response.setHeader('X-RateLimit-Remaining', '0');
          response.setHeader(
            'X-RateLimit-Reset',
            String(Math.ceil(Date.now() / 1000) + retryAfter),
          );
        }
        return writeHead(...args);
      }) as Response['writeHead'];
      next();
    },
  );
  app.enableCors({
    origin: env.corsOrigins,
    credentials: true,
    exposedHeaders: [
      'set-auth-token',
      'X-Request-ID',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'Retry-After',
      'X-Retry-After',
    ],
  });
  app.use(helmet());
}
