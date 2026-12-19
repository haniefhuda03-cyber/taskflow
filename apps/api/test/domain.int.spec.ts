import 'reflect-metadata';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { Writable } from 'node:stream';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import request from 'supertest';

const execute = promisify(execFile);
const ownerId = '11111111-1111-4111-8111-111111111001';
const memberId = '11111111-1111-4111-8111-111111111002';
const sprint03Id = '22222222-2222-4222-8222-222222222003';
const sprint04Id = '22222222-2222-4222-8222-222222222004';
const labelAuthId = '33333333-3333-4333-8333-333333333001';
let postgresContainer: StartedTestContainer;
let redisContainer: StartedTestContainer;
let app: Awaited<ReturnType<typeof createApp>>;
let ownerToken = '';
let memberToken = '';
let redisStopped = false;
const authLogChunks: string[] = [];
const authLogStream = new Writable({
  write(chunk: Buffer, _encoding, callback) {
    authLogChunks.push(chunk.toString());
    callback();
  },
});

function taskId(number: number): string {
  return `44444444-4444-4444-8444-444444444${number}`;
}

function authorization(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function createApp() {
  process.env.DATABASE_URL =
    `postgresql://taskflow:taskflow_local@${postgresContainer.getHost()}:${postgresContainer.getMappedPort(5432)}/taskflow`;
  process.env.REDIS_URL =
    `redis://${redisContainer.getHost()}:${redisContainer.getMappedPort(6379)}`;
  process.env.PORT = '4010';
  process.env.RESEND_API_KEY = '';
  process.env.MAIL_FROM = '';
  process.env.RESEND_TEST_RECIPIENT = '';
  process.env.NODE_ENV = 'test';
  process.env.CORS_ORIGINS = 'http://localhost:3000';
  process.env.BETTER_AUTH_SECRET = 'test-secret-at-least-32-characters-long';
  process.env.BETTER_AUTH_URL = 'http://localhost:4010';
  process.env.DEMO_MODE = 'true';
  process.env.SEED_DEMO_PASSWORD = 'TaskFlowTest123!';
  process.env.TRUST_PROXY = 'false';

  const migrationCwd = existsSync(resolve(process.cwd(), 'prisma/schema.prisma'))
    ? process.cwd()
    : resolve(process.cwd(), 'apps/api');
  const prismaCli = resolve(migrationCwd, '..', '..', 'node_modules', 'prisma', 'build', 'index.js');
  await execute(
    process.execPath,
    [prismaCli, 'migrate', 'deploy', '--schema', 'prisma/schema.prisma'],
    { cwd: migrationCwd, env: process.env, windowsHide: true },
  );

  const { seedDemo } = await import('../prisma/seed.js');
  await seedDemo();

  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../src/app.module.js');
  const { configureHttpApp } = await import('../src/http/configure-http.js');
  const express = await import('express');
  const nestApp = await NestFactory.create(AppModule, {
    logger: false,
    bodyParser: false,
  });
  const expressApp = nestApp.getHttpAdapter().getInstance();
  expressApp.use(express.default.json({ limit: '1mb' }));
  expressApp.use(express.default.urlencoded({ extended: true, limit: '1mb' }));
  configureHttpApp(nestApp, authLogStream);
  await nestApp.init();
  return nestApp;
}

async function signIn(email: string, password: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-in/email')
    .set('Origin', 'http://localhost:3000')
    .send({ email, password });
  assert.equal(response.status, 200);
  const token = response.headers['set-auth-token'] ?? response.body?.token ?? '';
  return String(token);
}

async function directAuthRequest(
  auth: { handler: (request: Request) => Promise<Response> },
  path: string,
  body: object,
  ip: string,
  origin?: string,
): Promise<Response> {
  const headers = new Headers({
    'content-type': 'application/json',
    'x-forwarded-for': ip,
  });
  if (origin) headers.set('origin', origin);
  return auth.handler(new Request(`http://localhost:4010/api/v1/auth${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  }));
}

before(async () => {
  postgresContainer = await new GenericContainer('postgres:17-alpine')
    .withEnvironment({
      POSTGRES_USER: 'taskflow',
      POSTGRES_PASSWORD: 'taskflow_local',
      POSTGRES_DB: 'taskflow',
    })
    .withExposedPorts(5432)
    .start();
  redisContainer = await new GenericContainer('redis:7-alpine')
    .withExposedPorts(6379)
    .start();
  app = await createApp();
  ownerToken = await signIn('hanif@taskflow.dev', 'TaskFlowTest123!');
  memberToken = await signIn('raka@taskflow.dev', 'TaskFlowTest123!');
});

after(async () => {
  if (app) await app.close();
  if (redisContainer && !redisStopped) await redisContainer.stop();
  await postgresContainer?.stop();
});

test('1. Protected routes reject requests without authentication', async () => {
  const response = await request(app.getHttpServer()).get('/api/v1/tasks');
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'AUTH_UNAUTHORIZED');
});

test('2. Sign-up ignores OWNER role input in demo and non-demo modes', async () => {
  const demoEmail = 'role-input-demo@taskflow.test';
  const demoSignup = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-up/email')
    .set('Origin', 'http://localhost:3000')
    .send({
      name: 'Demo Role Input',
      email: demoEmail,
      password: 'StrongDemoPassword123!',
      role: 'OWNER',
    });
  assert.ok(demoSignup.status < 400, JSON.stringify(demoSignup.body));

  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const prisma = app.get(PrismaService);
  const demoUser = await prisma.user.findUnique({ where: { email: demoEmail } });
  assert.equal(demoUser?.role, 'VIEWER');

  const { createAuth } = await import('../src/auth/auth.config.js');
  const nonDemoAuth = createAuth(prisma, false);
  const nonDemoEmail = 'role-input-member@taskflow.test';
  const nonDemoSignup = await directAuthRequest(
    nonDemoAuth,
    '/sign-up/email',
    {
      name: 'Non-Demo Role Input',
      email: nonDemoEmail,
      password: 'StrongMemberPassword123!',
      role: 'OWNER',
    },
    '192.0.2.22',
    'http://localhost:3000',
  );
  assert.ok(nonDemoSignup.status < 400, await nonDemoSignup.text());
  const nonDemoUser = await prisma.user.findUnique({ where: { email: nonDemoEmail } });
  assert.equal(nonDemoUser?.role, 'MEMBER');

  const { DomainController } = await import('../src/domain/domain.controller.js');
  const { DomainService } = await import('../src/domain/domain.service.js');
  const { HealthController } = await import('../src/health/health.controller.js');
  const { HealthService } = await import('../src/health/health.service.js');
  const { PoliciesGuard } = await import('../src/authorization/policies.guard.js');
  const { AbilityFactory } = await import('../src/authorization/ability.factory.js');
  const { RedisThrottlerGuard } = await import('../src/common/redis-throttler.guard.js');
  const { Reflector } = await import('@nestjs/core');
  const { RedisService } = await import('../src/redis/redis.service.js');
  for (const [provider, length] of [
    [DomainController, 1],
    [DomainService, 1],
    [HealthController, 1],
    [HealthService, 2],
    [PoliciesGuard, 2],
    [RedisThrottlerGuard, 4],
  ] as const) {
    assert.equal(
      Reflect.getMetadata('design:paramtypes', provider)?.length,
      length,
      `${provider.name} constructor metadata was not emitted.`,
    );
  }
  assert.equal(Reflect.getMetadata('design:paramtypes', DomainController)[0], DomainService);
  assert.equal(Reflect.getMetadata('design:paramtypes', DomainService)[0], PrismaService);
  assert.equal(Reflect.getMetadata('design:paramtypes', HealthController)[0], HealthService);
  assert.deepEqual(Reflect.getMetadata('design:paramtypes', HealthService), [
    PrismaService,
    RedisService,
  ]);
  assert.deepEqual(Reflect.getMetadata('design:paramtypes', PoliciesGuard), [
    Reflector,
    AbilityFactory,
  ]);
  assert.deepEqual(Reflect.getMetadata('design:paramtypes', RedisThrottlerGuard).slice(2), [
    Reflector,
    RedisService,
  ]);
  const explicitDependencies = Reflect.getMetadata('self:paramtypes', RedisThrottlerGuard);
  assert.ok(explicitDependencies.some((dependency: { index: number }) => dependency.index === 0));
  assert.ok(explicitDependencies.some((dependency: { index: number }) => dependency.index === 1));
});

test('3. Invalid credentials honor trusted, missing, and untrusted origins', async () => {
  const trustedOrigin = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-in/email')
    .set('Origin', 'http://localhost:3000')
    .send({ email: 'missing@taskflow.test', password: 'InvalidPassword123!' });
  const noOrigin = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-in/email')
    .send({ email: 'missing@taskflow.test', password: 'InvalidPassword123!' });
  const untrustedOrigin = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-in/email')
    .set('Origin', 'https://untrusted.invalid')
    .send({ email: 'missing@taskflow.test', password: 'InvalidPassword123!' });

  assert.equal(trustedOrigin.status, 401);
  assert.equal(noOrigin.status, 401);
  assert.equal(untrustedOrigin.status, 403);
});

test('4. Member IDOR and hard-delete probes return their RBAC errors', async () => {
  const idor = await request(app.getHttpServer())
    .patch(`/api/v1/tasks/${taskId(102)}`)
    .set(authorization(memberToken))
    .send({ title: 'Cross-user update' });
  const hardDelete = await request(app.getHttpServer())
    .delete(`/api/v1/tasks/${taskId(105)}?permanent=true`)
    .set(authorization(memberToken));

  assert.equal(idor.status, 403);
  assert.equal(idor.body.error.code, 'FORBIDDEN_RESOURCE');
  assert.equal(hardDelete.status, 403);
  assert.equal(hardDelete.body.error.code, 'FORBIDDEN_HARD_DELETE');
});

test('5. Completed sprints reject sprint, task, subtask, and label mutations for owners', async () => {
  const sprint = await request(app.getHttpServer())
    .patch(`/api/v1/sprints/${sprint03Id}`)
    .set(authorization(ownerToken))
    .send({ name: 'Immutable sprint' });
  const task = await request(app.getHttpServer())
    .patch(`/api/v1/tasks/${taskId(114)}`)
    .set(authorization(ownerToken))
    .send({ title: 'Immutable task' });
  const subtask = await request(app.getHttpServer())
    .patch(`/api/v1/tasks/${taskId(114)}/subtasks/55555555-5555-4555-8555-555555551141`)
    .set(authorization(ownerToken))
    .send({ title: 'Immutable subtask' });
  const label = await request(app.getHttpServer())
    .post(`/api/v1/tasks/${taskId(114)}/labels/${labelAuthId}`)
    .set(authorization(ownerToken));

  for (const response of [sprint, task, subtask, label]) {
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'SPRINT_ALREADY_COMPLETED');
  }
});

test('6. Invalid state transitions and initial DONE status return 422', async () => {
  const transition = await request(app.getHttpServer())
    .patch(`/api/v1/tasks/${taskId(111)}/status`)
    .set(authorization(ownerToken))
    .send({ status: 'DONE' });
  const createDone = await request(app.getHttpServer())
    .post('/api/v1/tasks')
    .set(authorization(ownerToken))
    .send({ title: 'Invalid initial status', status: 'DONE', priority: 'LOW', storyPoints: 1 });

  assert.equal(transition.status, 422);
  assert.equal(transition.body.error.code, 'INVALID_STATUS_TRANSITION');
  assert.equal(createDone.status, 422);
  assert.equal(createDone.body.error.code, 'INVALID_STATUS_TRANSITION');
});

test('7. Metadata PATCH rejects ownerId, status, position, and sprintId', async () => {
  const invalidFields = [
    { ownerId },
    { status: 'TODO' },
    { position: 1000 },
    { sprintId: sprint04Id },
  ];
  for (const body of invalidFields) {
    const response = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${taskId(109)}`)
      .set(authorization(ownerToken))
      .send(body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
  }
});

test('8. Auth and business rate limits return 429 with rate-limit headers', async () => {
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const { createAuth } = await import('../src/auth/auth.config.js');
  const auth = createAuth(app.get(PrismaService), true);
  const authResponses: Response[] = [];
  for (let attempt = 0; attempt < 11; attempt += 1) {
    authResponses.push(await directAuthRequest(
      auth,
      '/sign-in/email',
      { email: 'missing@taskflow.test', password: 'InvalidPassword123!' },
      '192.0.2.81',
      'http://localhost:3000',
    ));
  }
  const authLimited = authResponses.find((response) => response.status === 429);
  assert.ok(authLimited, 'Better Auth did not enforce its sign-in bucket.');
  assert.ok(authLimited.headers.get('x-retry-after'));

  const { RedisService } = await import('../src/redis/redis.service.js');
  const redis = app.get(RedisService).getClient();
  await redis.flushDb();
  let limitedResponse: request.Response | undefined;
  for (let attempt = 0; attempt < 101; attempt += 1) {
    const response = await request(app.getHttpServer()).get('/api/v1/tasks');
    if (response.status === 429) {
      limitedResponse = response;
      break;
    }
    assert.equal(response.status, 401);
  }
  assert.ok(limitedResponse, 'Business throttler did not enforce the 100-request limit.');
  assert.equal(limitedResponse.headers['x-ratelimit-limit-business'], '100');
  assert.ok(limitedResponse.headers['x-ratelimit-remaining-business']);
  assert.ok(limitedResponse.headers['x-ratelimit-reset-business']);
  assert.ok(limitedResponse.headers['retry-after']);
});

test('9. Activity-log failure rolls back the task mutation', async () => {
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const prisma = app.get(PrismaService);
  const targetId = taskId(109);
  const original = await prisma.task.findUniqueOrThrow({ where: { id: targetId } });
  await prisma.$executeRaw`
    ALTER TABLE task_activity_logs
    ADD CONSTRAINT test_reject_activity_request CHECK (request_id <> 'fail-activity-log')
  `;
  try {
    const response = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${targetId}`)
      .set(authorization(ownerToken))
      .set('X-Request-ID', 'fail-activity-log')
      .send({ title: 'This update must roll back' });
    assert.equal(response.status, 500);
    const afterFailure = await prisma.task.findUniqueOrThrow({ where: { id: targetId } });
    assert.equal(afterFailure.title, original.title);
  } finally {
    await prisma.$executeRaw`
      ALTER TABLE task_activity_logs
      DROP CONSTRAINT test_reject_activity_request
    `;
  }
});

test('10. Soft delete, hard delete, restore fallback, and detached audit snapshots work', async () => {
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const prisma = app.get(PrismaService);
  const targetId = taskId(109);

  const softDelete = await request(app.getHttpServer())
    .delete(`/api/v1/tasks/${targetId}`)
    .set(authorization(ownerToken));
  assert.equal(softDelete.status, 200);

  const hardDelete = await request(app.getHttpServer())
    .delete(`/api/v1/tasks/${targetId}?permanent=true`)
    .set(authorization(ownerToken));
  assert.equal(hardDelete.status, 204);

  const audit = await request(app.getHttpServer())
    .get('/api/v1/activities?taskCode=TSK-109')
    .set(authorization(ownerToken));
  assert.equal(audit.status, 200);
  const hardDeleteLog = audit.body.data.find(
    (entry: { action: string }) => entry.action === 'TASK_HARD_DELETED',
  );
  assert.ok(hardDeleteLog);
  assert.equal(hardDeleteLog.taskId, null);
  assert.equal(hardDeleteLog.taskCodeSnapshot, 'TSK-109');
  assert.equal(hardDeleteLog.taskTitleSnapshot, 'Expose CRUD endpoints for labels & task-label attachments');

  const createdSprint = await request(app.getHttpServer())
    .post('/api/v1/sprints')
    .set(authorization(ownerToken))
    .send({
      name: 'Restore fallback sprint',
      goal: 'Verify completed-sprint restoration.',
      startDate: '2027-01-01T00:00:00.000Z',
      endDate: '2027-01-14T23:59:59.000Z',
    });
  assert.equal(createdSprint.status, 201);
  const createdTask = await request(app.getHttpServer())
    .post('/api/v1/tasks')
    .set(authorization(ownerToken))
    .send({
      title: 'Restore fallback task',
      status: 'TODO',
      sprintId: createdSprint.body.data.id,
      priority: 'LOW',
      storyPoints: 1,
    });
  assert.equal(createdTask.status, 201);
  const createdTaskId = createdTask.body.data.id as string;
  const softDeleteCreated = await request(app.getHttpServer())
    .delete(`/api/v1/tasks/${createdTaskId}`)
    .set(authorization(ownerToken));
  assert.equal(softDeleteCreated.status, 200);
  await prisma.sprint.update({
    where: { id: createdSprint.body.data.id },
    data: { status: 'COMPLETED' },
  });
  const restored = await request(app.getHttpServer())
    .post(`/api/v1/tasks/${createdTaskId}/restore`)
    .set(authorization(ownerToken));
  assert.equal(restored.status, 200);
  assert.equal(restored.body.data.status, 'BACKLOG');
  assert.deepEqual(restored.body.meta.warnings, [
    'RESTORED_TO_BACKLOG_FROM_COMPLETED_SPRINT',
  ]);
  const restoredRecord = await prisma.task.findUniqueOrThrow({ where: { id: createdTaskId } });
  assert.equal(restoredRecord.sprintId, null);
  assert.equal(restoredRecord.status, 'BACKLOG');
  assert.equal(restoredRecord.deletedAt, null);
});

test('11. Demo reset gates by mode and preserves task-code sequence high-water marks', async () => {
  const { env } = await import('../src/config/env.js');
  const originalDemoMode = env.demoMode;
  env.demoMode = false;
  try {
    const disabled = await request(app.getHttpServer())
      .post('/api/v1/demo/reset')
      .set(authorization(ownerToken));
    assert.equal(disabled.status, 404);
    assert.equal(disabled.body.error.code, 'DEMO_MODE_DISABLED');
  } finally {
    env.demoMode = originalDemoMode;
  }

  const reset = await request(app.getHttpServer())
    .post('/api/v1/demo/reset')
    .set(authorization(ownerToken));
  assert.equal(reset.status, 200);
  const firstCreated = await request(app.getHttpServer())
    .post('/api/v1/tasks')
    .set(authorization(ownerToken))
    .send({ title: 'Post-reset sequence verification', status: 'BACKLOG', priority: 'LOW', storyPoints: 1 });
  assert.equal(firstCreated.status, 201);
  assert.equal(firstCreated.body.data.code, 'TSK-115');

  const deletedCreated = await request(app.getHttpServer())
    .delete(`/api/v1/tasks/${firstCreated.body.data.id}?permanent=true`)
    .set(authorization(ownerToken));
  assert.equal(deletedCreated.status, 204);

  const { seedDemoInTransaction } = await import('../prisma/seed.js');
  const { PrismaService } = await import('../src/prisma/prisma.service.js');
  const prisma = app.get(PrismaService);
  await prisma.$transaction((tx) => seedDemoInTransaction(tx));
  const nextCreated = await request(app.getHttpServer())
    .post('/api/v1/tasks')
    .set(authorization(ownerToken))
    .send({ title: 'High-water mark verification', status: 'BACKLOG', priority: 'LOW', storyPoints: 1 });
  assert.equal(nextCreated.status, 201);
  assert.equal(nextCreated.body.data.code, 'TSK-116');
});

test('12. Label attachment is idempotent and label uniqueness is case-insensitive', async () => {
  const attachUrl = `/api/v1/tasks/${taskId(111)}/labels/${labelAuthId}`;
  const first = await request(app.getHttpServer())
    .post(attachUrl)
    .set(authorization(ownerToken));
  const second = await request(app.getHttpServer())
    .post(attachUrl)
    .set(authorization(ownerToken));
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);

  const duplicate = await request(app.getHttpServer())
    .post('/api/v1/labels')
    .set(authorization(ownerToken))
    .send({ name: 'aUtH', colorHex: '#10B981' });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'LABEL_NAME_CONFLICT');
});

test('13. CORS exposes required headers and successful sign-in logs redact auth headers', async () => {
  const preflight = await request(app.getHttpServer())
    .options('/api/v1/auth/sign-in/email')
    .set('Origin', 'http://localhost:3000')
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'content-type');
  assert.equal(preflight.status, 204);
  const exposedHeaders = String(preflight.headers['access-control-expose-headers']).toLowerCase();
  for (const header of [
    'set-auth-token',
    'x-request-id',
    'x-ratelimit-limit',
    'x-ratelimit-remaining',
    'x-ratelimit-reset',
    'retry-after',
  ]) {
    assert.ok(exposedHeaders.includes(header), `CORS does not expose ${header}.`);
  }

  const logs: string[] = [];
  authLogChunks.length = 0;
  const signInResponse = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-in/email')
    .set('Origin', 'http://localhost:3000')
    .send({ email: 'hanif@taskflow.dev', password: 'TaskFlowTest123!' });
  assert.equal(signInResponse.status, 200);
  await new Promise((resolve) => setImmediate(resolve));
  logs.push(...authLogChunks);
  const logText = logs.join('');
  assert.ok(logText.length > 0, 'No Pino request log was captured.');
  assert.ok(logText.includes('[REDACTED]'));
  const successLog = JSON.parse(logText.trim().split(/\r?\n/)[0]!) as Record<string, unknown>;
  assert.equal(successLog.requestId, signInResponse.headers['x-request-id']);
  assert.equal(successLog.method, 'POST');
  assert.equal(successLog.path, '/api/v1/auth/sign-in/email');
  assert.equal(successLog.statusCode, 200);
  assert.equal(typeof successLog.latencyMs, 'number');
  assert.equal(successLog.userId, null);
  assert.ok(signInResponse.headers['set-auth-token']);
  assert.ok(signInResponse.headers['set-cookie']);
  assert.ok(!logText.includes(signInResponse.headers['set-auth-token']));
  assert.ok(!logText.includes(String(signInResponse.headers['set-cookie'])));
  assert.ok(!logText.includes('TaskFlowTest123!'));

  let authLimited: request.Response | undefined;
  for (let attempt = 0; attempt < 7; attempt += 1) {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/sign-in/email')
      .set('Origin', 'http://localhost:3000')
      .send({ email: 'missing@taskflow.test', password: 'InvalidPassword123!' });
    if (response.status === 429) {
      authLimited = response;
      break;
    }
    assert.equal(response.status, 401);
  }
  assert.ok(authLimited, 'The mounted Better Auth bucket did not enforce its sign-in limit.');
  assert.equal(authLimited.headers['x-ratelimit-limit'], '10');
  assert.equal(authLimited.headers['x-ratelimit-remaining'], '0');
  assert.ok(authLimited.headers['retry-after']);

  const { Logger } = await import('@nestjs/common');
  const { RedisService } = await import('../src/redis/redis.service.js');
  const redisClient = app.get(RedisService).getClient();
  const warnings: string[] = [];
  const originalWarn = Logger.prototype.warn;
  Logger.prototype.warn = function (message: unknown) {
    warnings.push(String(message));
  };
  try {
    await redisContainer.stop();
    redisStopped = true;
    const failOpen = await request(app.getHttpServer())
      .get('/api/v1/tasks')
      .set(authorization(ownerToken))
      .timeout({ response: 5000, deadline: 7000 });
    assert.equal(failOpen.status, 200);
    assert.ok(
      warnings.some((warning) => warning.includes('fail-open')),
      'Redis outage did not emit a fail-open warning.',
    );
  } finally {
    if (redisClient.isOpen) {
      redisClient.destroy();
    }
    Logger.prototype.warn = originalWarn;
  }
});
