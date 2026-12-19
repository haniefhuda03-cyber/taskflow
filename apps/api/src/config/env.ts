import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

const envFiles = [
  resolve(process.cwd(), '../../.env'),
  resolve(process.cwd(), '.env'),
];
const envFile = envFiles.find((candidate) => existsSync(candidate));

if (envFile) {
  dotenv.config({ path: envFile });
}

const originSchema = z
  .string()
  .url()
  .refine((origin) => origin !== '*', 'Wildcard origins are not allowed.');

export const timeZoneSchema = z.string().max(64).refine((value) => {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return /^[A-Za-z]/.test(value); }
  catch { return false; }
}, 'Use an IANA time zone like Asia/Jakarta.');

const EnvSchema = z
  .object({
    SERVER_TIME_ZONE: timeZoneSchema.default('Asia/Jakarta'),
    RESEND_TEST_RECIPIENT: z.union([z.email(), z.literal('')]).optional(),
    MAIL_FROM: z.string().trim().default('').refine((value) => {
      if (!value) return true;
      const address = value.match(/^[^<>\r\n,]+<([^<>]+)>$/)?.[1] ?? value;
      return z.email().safeParse(address).success;
    }, 'Use a single sender address, optionally with a display name.'),
    RESEND_API_KEY: z.string().trim().default('').refine(
      (value) => !value || /^re_[A-Za-z0-9_-]{12,}$/.test(value),
      'Invalid Resend API key format.',
    ),
    DATABASE_URL: z
      .string()
      .url()
      .refine(
        (value) => value.startsWith('postgres://') || value.startsWith('postgresql://'),
        'DATABASE_URL must use the postgres or postgresql protocol.',
      ),
    REDIS_URL: z
      .string()
      .url()
      .refine(
        (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
        'REDIS_URL must use the redis or rediss protocol.',
      ),
    PORT: z.coerce.number().int().min(1).max(65535),
    CORS_ORIGINS: z
      .string()
      .transform((value) => value.split(',').map((origin) => origin.trim()))
      .pipe(z.array(originSchema).min(1)),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.string().url(),
    DEMO_MODE: z.enum(['true', 'false']).transform((value) => value === 'true'),
    SEED_DEMO_PASSWORD: z.string().optional(),
    TRUST_PROXY: z
      .enum(['false', 'true'])
      .or(z.coerce.number().int().min(0))
      .optional()
      .default('false'),
  })
  .superRefine((config, context) => {
    if (/@resend\.dev>?$/i.test(config.MAIL_FROM) && !config.RESEND_TEST_RECIPIENT) {
      context.addIssue({
        code: 'custom', path: ['RESEND_TEST_RECIPIENT'],
        message: 'The Resend test sender requires your Resend account email.',
      });
    }
    if (!!config.MAIL_FROM !== !!config.RESEND_API_KEY) {
      context.addIssue({
        code: 'custom',
        path: ['MAIL_FROM'],
        message: 'Set both MAIL_FROM and RESEND_API_KEY, or leave both empty.',
      });
    }
    if (config.DEMO_MODE && !config.SEED_DEMO_PASSWORD) {
      context.addIssue({
        code: 'custom',
        path: ['SEED_DEMO_PASSWORD'],
        message: 'SEED_DEMO_PASSWORD is required when DEMO_MODE=true.',
      });
    }
  });

const result = EnvSchema.safeParse(process.env);

if (!result.success) {
  const details = result.error.issues
    .map((issue) => `${issue.path.join('.') || 'environment'}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = {
  mailTestRecipient: result.data.RESEND_TEST_RECIPIENT?.toLowerCase(),
  mailFrom: result.data.MAIL_FROM,
  mailKey: result.data.RESEND_API_KEY,
  serverZone: result.data.SERVER_TIME_ZONE,
  databaseUrl: result.data.DATABASE_URL,
  redisUrl: result.data.REDIS_URL,
  port: result.data.PORT,
  corsOrigins: result.data.CORS_ORIGINS,
  betterAuthSecret: result.data.BETTER_AUTH_SECRET,
  betterAuthUrl: result.data.BETTER_AUTH_URL,
  demoMode: result.data.DEMO_MODE,
  seedDemoPassword: result.data.SEED_DEMO_PASSWORD,
  trustProxy: result.data.TRUST_PROXY,
};
