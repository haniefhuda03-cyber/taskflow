import { Module } from '@nestjs/common';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { LoggerModule } from 'nestjs-pino';
import { AuthorizationModule } from './authorization/authorization.module.js';
import { createAuth } from './auth/auth.config.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PrismaService } from './prisma/prisma.service.js';
import { RedisModule } from './redis/redis.module.js';
import { APP_FILTER } from '@nestjs/core';
import { TaskFlowExceptionFilter } from './common/taskflow-exception.filter.js';
import { DomainModule } from './domain/domain.module.js';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  RedisThrottlerStorage,
  ThrottlerAlgorithm,
} from '@nestjs-redis/throttler-storage';
import { RedisThrottlerGuard } from './common/redis-throttler.guard.js';
import { RedisService } from './redis/redis.service.js';
import { requestLogFields, safeLogPath } from './http/request-log-fields.js';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        serializers: { req: (r) => ({id:r.id,method:r.method,url:safeLogPath(r.url)}),res:(r)=>({statusCode:r.statusCode}) },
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
          requestId:
            request.id,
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
    }),
    ThrottlerModule.forRootAsync({
      imports: [RedisModule],
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ name: 'business', ttl: 60000, limit: 100 }],
        storage: new RedisThrottlerStorage(
          redis.getClient(),
          ThrottlerAlgorithm.SlidingWindowCounter,
        ),
      }),
    }),
    PrismaModule,
    RedisModule,
    AuthorizationModule,
    HealthModule,
    DomainModule,
    AuthModule.forRootAsync({
      imports: [PrismaModule],
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => ({
        auth: createAuth(prisma),
        bodyParser: {
          json: { enabled: true, limit: '7mb' },
          urlencoded: { enabled: true, extended: true, limit: '1mb' },
        },
      }),
    }),
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: RedisThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: TaskFlowExceptionFilter,
    },
  ],
})
export class AppModule {}
