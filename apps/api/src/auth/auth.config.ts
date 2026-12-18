import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { bearer } from 'better-auth/plugins/bearer';
import { env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

export function createAuth(prisma: PrismaService, demoMode = env.demoMode) {
  return betterAuth({
    appName: 'TaskFlow API Studio',
    baseURL: env.betterAuthUrl,
    basePath: '/api/v1/auth',
    secret: env.betterAuthSecret,
    trustedOrigins: env.corsOrigins,
    database: prismaAdapter(prisma, { provider: 'postgresql' }),
    plugins: [bearer()],
    emailAndPassword: {
      enabled: true,
    },
    user: {
      additionalFields: {
        role: {
          type: 'string',
          required: true,
          input: false,
          defaultValue: demoMode ? 'VIEWER' : 'MEMBER',
        },
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 60, max: 10 },
      },
    },
    advanced: {
      database: {
        generateId: 'uuid',
      },
      ipAddress: {
        ipAddressHeaders: ['x-forwarded-for'],
      },
    },
  });
}
