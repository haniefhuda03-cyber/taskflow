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

const EnvSchema = z
  .object({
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
