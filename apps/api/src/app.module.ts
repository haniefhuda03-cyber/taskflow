import { Module } from '@nestjs/common';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { LoggerModule } from 'nestjs-pino';
import { AuthorizationModule } from './authorization/authorization.module.js';
import { createAuth } from './auth/auth.config.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PrismaService } from './prisma/prisma.service.js';
import { RedisModule } from './redis/redis.module.js';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.body.password',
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
      },
    }),
    PrismaModule,
    RedisModule,
    AuthorizationModule,
    HealthModule,
    AuthModule.forRootAsync({
      imports: [PrismaModule],
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => ({
        auth: createAuth(prisma),
        bodyParser: {
          json: { enabled: true, limit: '1mb' },
          urlencoded: { enabled: true, extended: true, limit: '1mb' },
        },
      }),
    }),
  ],
})
export class AppModule {}
