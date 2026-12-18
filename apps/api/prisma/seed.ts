import { hashPassword } from 'better-auth/crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import { env } from '../src/config/env.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.databaseUrl }),
});

const ownerId = '11111111-1111-4111-8111-111111111001';
const memberId = '11111111-1111-4111-8111-111111111002';
const viewerId = '11111111-1111-4111-8111-111111111003';
const sprint03Id = '22222222-2222-4222-8222-222222222003';
const sprint04Id = '22222222-2222-4222-8222-222222222004';

const users = [
  { id: ownerId, name: 'Hanif Miftahulhuda', email: 'hanif@taskflow.dev', role: 'OWNER' as const },
  { id: memberId, name: 'Raka Pratama', email: 'raka@taskflow.dev', role: 'MEMBER' as const },
  { id: viewerId, name: 'Guest Recruiter', email: 'recruiter@guest.dev', role: 'VIEWER' as const },
];

const sprints = [
  {
    id: sprint03Id,
    name: 'Sprint 03 - Core Schema & CRUD',
    goal: 'Complete the core schema and CRUD foundation.',
    status: 'COMPLETED' as const,
    wipLimitInProgress: 3,
    startDate: new Date('2026-11-23T00:00:00.000Z'),
    endDate: new Date('2026-12-06T23:59:59.000Z'),
  },
  {
    id: sprint04Id,
    name: 'Sprint 04 - Auth Hardening & Perf',
    goal: 'Harden authentication and improve performance.',
    status: 'ACTIVE' as const,
    wipLimitInProgress: 3,
    startDate: new Date('2026-12-07T00:00:00.000Z'),
    endDate: new Date('2026-12-20T23:59:59.000Z'),
  },
];

const labels = [
  { id: '33333333-3333-4333-8333-333333333001', name: 'Auth', colorHex: '#10B981' },
  { id: '33333333-3333-4333-8333-333333333002', name: 'DB', colorHex: '#38BDF8' },
  { id: '33333333-3333-4333-8333-333333333003', name: 'API', colorHex: '#06B6D4' },
  { id: '33333333-3333-4333-8333-333333333004', name: 'Redis', colorHex: '#F43F5E' },
  { id: '33333333-3333-4333-8333-333333333005', name: 'Testing', colorHex: '#FBBF24' },
  { id: '33333333-3333-4333-8333-333333333006', name: 'DX', colorHex: '#94A3B8' },
];

interface SeedTask {
  number: number;
  code: string;
  sprintId: string | null;
  status: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  storyPoints: number;
  ownerId: string;
  assigneeId: string | null;
  title: string;
  labelNames: string[];
  subtasks: { title: string; isCompleted: boolean }[];
}

const tasks: SeedTask[] = [
  {
    number: 101, code: 'TSK-101', sprintId: sprint04Id, status: 'DONE', priority: 'HIGH',
    storyPoints: 3, ownerId, assigneeId: ownerId,
    title: 'Integrate better-auth bearer plugin & bodyParser:false in NestJS',
    labelNames: ['Auth', 'API'],
    subtasks: [
      { title: 'Configure the Better Auth bearer plugin.', isCompleted: true },
      { title: 'Mount the auth handler in NestJS.', isCompleted: true },
      { title: 'Verify the raw request body handling.', isCompleted: true },
    ],
  },
  {
    number: 102, code: 'TSK-102', sprintId: sprint04Id, status: 'IN_PROGRESS', priority: 'HIGH',
    storyPoints: 3, ownerId, assigneeId: ownerId,
    title: 'Add composite index (sprint_id, status, position) on tasks',
    labelNames: ['DB'],
    subtasks: [
      { title: 'Add the composite index to the Prisma model.', isCompleted: true },
      { title: 'Generate the migration.', isCompleted: true },
      { title: 'Verify the query plan.', isCompleted: false },
    ],
  },
  {
    number: 103, code: 'TSK-103', sprintId: sprint04Id, status: 'IN_PROGRESS', priority: 'URGENT',
    storyPoints: 5, ownerId, assigneeId: memberId,
    title: 'Configure Redis SlidingWindowCounter on ThrottlerGuard',
    labelNames: ['Redis', 'API'],
    subtasks: [
      { title: 'Configure Redis-backed request counters.', isCompleted: true },
      { title: 'Add the sliding-window strategy.', isCompleted: false },
      { title: 'Verify rate-limit response headers.', isCompleted: false },
    ],
  },
  {
    number: 104, code: 'TSK-104', sprintId: sprint04Id, status: 'IN_PROGRESS', priority: 'HIGH',
    storyPoints: 5, ownerId, assigneeId: ownerId,
    title: 'Enforce CASL v7 ownership rules to block cross-user IDOR (403)',
    labelNames: ['Auth', 'Testing'],
    subtasks: [
      { title: 'Define AbilityFactory using createMongoAbility', isCompleted: true },
      { title: 'Add PoliciesGuard decorator check on PATCH routes', isCompleted: true },
      { title: 'Write MEMBER A vs MEMBER B integration test', isCompleted: false },
      { title: 'Verify hard delete rejects non-OWNER with 403', isCompleted: false },
    ],
  },
  {
    number: 105, code: 'TSK-105', sprintId: sprint04Id, status: 'IN_PROGRESS', priority: 'MEDIUM',
    storyPoints: 2, ownerId: memberId, assigneeId: memberId,
    title: 'Implement atomic status transition & append-only audit log',
    labelNames: ['API', 'DB'],
    subtasks: [
      { title: 'Validate status transitions.', isCompleted: true },
      { title: 'Write activity logs in the same transaction.', isCompleted: false },
    ],
  },
  {
    number: 106, code: 'TSK-106', sprintId: sprint04Id, status: 'IN_REVIEW', priority: 'HIGH',
    storyPoints: 5, ownerId, assigneeId: memberId,
    title: 'Run Testcontainers Postgres + Redis suite in GitHub Actions',
    labelNames: ['Testing', 'DX'],
    subtasks: [
      { title: 'Create PostgreSQL test containers.', isCompleted: true },
      { title: 'Create Redis test containers.', isCompleted: true },
      { title: 'Run integration tests in CI.', isCompleted: true },
    ],
  },
  {
    number: 107, code: 'TSK-107', sprintId: sprint04Id, status: 'IN_REVIEW', priority: 'MEDIUM',
    storyPoints: 3, ownerId: memberId, assigneeId: memberId,
    title: 'Wire nestjs-zod ZodSerializerInterceptor to strip credentials',
    labelNames: ['API', 'DX'],
    subtasks: [
      { title: 'Add response schemas.', isCompleted: true },
      { title: 'Verify credential fields are excluded.', isCompleted: true },
    ],
  },
  {
    number: 108, code: 'TSK-108', sprintId: sprint04Id, status: 'TODO', priority: 'MEDIUM',
    storyPoints: 2, ownerId, assigneeId: memberId,
    title: 'Add ON DELETE SET NULL + task_code_snapshot on activity logs',
    labelNames: ['DB'],
    subtasks: [
      { title: 'Add nullable task and actor foreign keys.', isCompleted: false },
      { title: 'Preserve task snapshots after deletion.', isCompleted: false },
    ],
  },
  {
    number: 109, code: 'TSK-109', sprintId: sprint04Id, status: 'TODO', priority: 'HIGH',
    storyPoints: 3, ownerId, assigneeId: ownerId,
    title: 'Expose CRUD endpoints for labels & task-label attachments',
    labelNames: ['API'],
    subtasks: [
      { title: 'Implement label management endpoints.', isCompleted: false },
      { title: 'Implement task-label attachment endpoints.', isCompleted: false },
      { title: 'Enforce parent task authorization.', isCompleted: false },
    ],
  },
  {
    number: 110, code: 'TSK-110', sprintId: sprint04Id, status: 'TODO', priority: 'LOW',
    storyPoints: 1, ownerId: memberId, assigneeId: null,
    title: 'Add nestjs-pino redaction rules for auth, cookie, and password',
    labelNames: ['DX'],
    subtasks: [
      { title: 'Redact authorization and cookie headers.', isCompleted: false },
      { title: 'Redact password and token fields.', isCompleted: false },
    ],
  },
  {
    number: 111, code: 'TSK-111', sprintId: null, status: 'BACKLOG', priority: 'MEDIUM',
    storyPoints: 3, ownerId, assigneeId: null,
    title: 'Generate type-safe Next.js SDK via @hey-api/openapi-ts',
    labelNames: ['API', 'DX'],
    subtasks: [
      { title: 'Export the API OpenAPI document.', isCompleted: false },
      { title: 'Generate and verify the frontend SDK.', isCompleted: false },
    ],
  },
  {
    number: 112, code: 'TSK-112', sprintId: null, status: 'BACKLOG', priority: 'LOW',
    storyPoints: 2, ownerId, assigneeId: null,
    title: 'Implement sprint complete carry-over endpoint & validation',
    labelNames: ['API'],
    subtasks: [
      { title: 'Define carry-over request validation.', isCompleted: false },
      { title: 'Implement the sprint completion transaction.', isCompleted: false },
    ],
  },
  {
    number: 113, code: 'TSK-113', sprintId: null, status: 'BACKLOG', priority: 'LOW',
    storyPoints: 3, ownerId: memberId, assigneeId: null,
    title: 'Add /health/ready probe verification for Postgres & Redis outage',
    labelNames: ['Redis', 'Testing'],
    subtasks: [
      { title: 'Probe PostgreSQL readiness.', isCompleted: false },
      { title: 'Probe Redis readiness.', isCompleted: false },
    ],
  },
  {
    number: 114, code: 'TSK-114', sprintId: sprint03Id, status: 'DONE', priority: 'HIGH',
    storyPoints: 3, ownerId, assigneeId: ownerId,
    title: 'Set up PostgreSQL task_code_seq sequence & idempotent seed',
    labelNames: ['DB', 'API'],
    subtasks: [
      { title: 'Create the task-code sequence.', isCompleted: true },
      { title: 'Seed canonical records idempotently.', isCompleted: true },
      { title: 'Verify the next task code is TSK-115.', isCompleted: true },
    ],
  },
];

const subtaskIdPrefix = '55555555-5555-4555-8555-55555555';
const activityIdPrefix = '66666666-6666-4666-8666-66666666';
const accountIdPrefix = '77777777-7777-4777-8777-77777777';
const labelByName = new Map(labels.map((label) => [label.name, label]));

async function seed(): Promise<void> {
  if (!env.demoMode) {
    console.log('DEMO_MODE=false; demo seed skipped.');
    return;
  }
  if (!env.seedDemoPassword) {
    throw new Error('SEED_DEMO_PASSWORD is required when DEMO_MODE=true.');
  }

  const passwordHash = env.seedDemoPassword
    ? await hashPassword(env.seedDemoPassword)
    : undefined;

  for (const user of users) {
    await prisma.user.upsert({
      where: { id: user.id },
      create: { ...user, emailVerified: true },
      update: { ...user, emailVerified: true },
    });
  }

  if (passwordHash) {
    for (const [index, user] of users.entries()) {
      const accountId = `${accountIdPrefix}${String(index + 1).padStart(4, '0')}`;
      const accountData = {
        id: accountId,
        accountId: user.id,
        providerId: 'credential',
        userId: user.id,
        password: passwordHash,
      };
      await prisma.account.upsert({
        where: { id: accountId },
        create: accountData,
        update: accountData,
      });
    }
  }

  for (const sprint of sprints) {
    await prisma.sprint.upsert({
      where: { id: sprint.id },
      create: sprint,
      update: sprint,
    });
  }

  for (const label of labels) {
    await prisma.label.upsert({
      where: { id: label.id },
      create: label,
      update: label,
    });
  }

  for (const task of tasks) {
    const taskId = `44444444-4444-4444-8444-444444444${task.number}`;
    const taskData = {
      id: taskId,
      code: task.code,
      title: task.title,
      descriptionMd:
        task.number === 104
          ? 'Ensure MEMBER can only update tasks where owner_id or assignee_id matches current session user.'
          : null,
      status: task.status,
      priority: task.priority,
      position: (task.number - 101) * 1000,
      storyPoints: task.storyPoints,
      dueDate: task.number === 104 ? new Date('2026-12-19T17:00:00.000Z') : null,
      sprintId: task.sprintId,
      ownerId: task.ownerId,
      assigneeId: task.assigneeId,
      deletedAt: null,
      ...(task.number === 104
        ? {
            createdAt: new Date('2026-12-08T02:15:00.000Z'),
            updatedAt: new Date('2026-12-17T09:42:00.000Z'),
          }
        : {}),
    };

    await prisma.task.upsert({
      where: { id: taskId },
      create: taskData,
      update: taskData,
    });

    for (const [index, subtask] of task.subtasks.entries()) {
      const id = `${subtaskIdPrefix}${String(task.number).slice(-3)}${index + 1}`;
      const subtaskData = {
        id,
        taskId,
        title: subtask.title,
        isCompleted: subtask.isCompleted,
        position: (index + 1) * 1000,
      };
      await prisma.subtask.upsert({
        where: { id },
        create: subtaskData,
        update: subtaskData,
      });
    }

    for (const labelName of task.labelNames) {
      const label = labelByName.get(labelName);
      if (!label) {
        throw new Error(`Unknown seed label: ${labelName}.`);
      }
      const taskLabel = { taskId, labelId: label.id };
      await prisma.taskLabel.upsert({
        where: { taskId_labelId: taskLabel },
        create: taskLabel,
        update: {},
      });
    }

    for (let index = 0; index < 2; index += 1) {
      const activityNumber = (task.number - 100) * 2 + index + 1;
      const id = `${activityIdPrefix}${String(activityNumber).padStart(4, '0')}`;
      const actor = users.find((user) => user.id === task.ownerId);
      if (!actor) {
        throw new Error(`Unknown task owner for ${task.code}.`);
      }
      const createdAt = new Date(Date.UTC(2026, 11, 1 + task.number - 100, index * 6));
      const activityData = {
        id,
        taskId,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actorId: actor.id,
        actorNameSnapshot: actor.name,
        action: index === 0 ? 'TASK_CREATED' : 'TASK_STATUS_RECORDED',
        beforeJson: index === 0 ? {} : { status: 'TODO' },
        afterJson: { status: task.status },
        requestId: `seed-${task.code.toLowerCase()}-${index + 1}`,
        createdAt,
      };
      await prisma.taskActivityLog.upsert({
        where: { id },
        create: activityData,
        update: activityData,
      });
    }

  }

  const task109 = tasks.find((task) => task.number === 109);
  if (!task109) {
    throw new Error('Canonical task TSK-109 is missing.');
  }
  const detachedLog = {
    id: `${activityIdPrefix}0901`,
    taskId: null,
    taskCodeSnapshot: task109.code,
    taskTitleSnapshot: task109.title,
    actorId: ownerId,
    actorNameSnapshot: 'Hanif Miftahulhuda',
    action: 'TASK_HARD_DELETED',
    beforeJson: {
      code: task109.code,
      deletedAt: '2026-12-18T05:10:00.000Z',
    },
    afterJson: Prisma.JsonNull,
    requestId: 'req_01j9k8m8f0e4',
    createdAt: new Date('2026-12-18T05:12:00.000Z'),
  };
  await prisma.taskActivityLog.upsert({
    where: { id: detachedLog.id },
    create: detachedLog,
    update: detachedLog,
  });

  await prisma.$queryRaw`
    SELECT setval(
      'task_code_seq',
      GREATEST(
        114,
        COALESCE((SELECT MAX(NULLIF(split_part(code, '-', 2), '')::integer) FROM tasks), 0),
        COALESCE((SELECT MAX(NULLIF(regexp_replace(task_code_snapshot, '[^0-9]', '', 'g'), '')::integer) FROM task_activity_logs), 0)
      ),
      true
    )
  `;

  console.log('Seed completed: 3 users, 2 sprints, 6 labels, 14 tasks.');
}

async function main(): Promise<void> {
  try {
    await seed();
  } catch (error) {
    console.error('Seed failed.', error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

await main();
