import { canMail, canSendTo, mail, mailTestMode } from '../domain/mail.js';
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
    emailVerification: canMail ? {
      sendOnSignUp: true,
      sendVerificationEmail: async ({user,url}) => { if (canSendTo(user.email)) await mail(user.email, 'Verify your TaskFlow email', 'Confirm your email using this link: '+url); },
    } : undefined,
    emailAndPassword: {
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: canMail ? async ({user,url}) => { if (canSendTo(user.email)) await mail(user.email, 'Reset your TaskFlow password', 'Use this link to reset your password: '+url); } : undefined,
      enabled: true,
    },
    user: {
      changeEmail: { enabled: canMail && !mailTestMode },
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
        '/send-verification-email': { window: 60, max: 5 },
        '/request-password-reset': { window: 60, max: 5 },
        '/change-email': { window: 60, max: 5 },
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
