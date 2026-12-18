import { hashPassword } from 'better-auth/crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { env } from '../src/config/env.js';
import { seedCanonicalDemo, type DemoSeedData } from './demo-seed.js';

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

export const canonicalDemoData: DemoSeedData = {
  ownerId,
  users,
  sprints,
  labels,
  tasks,
};

export async function seedDemoInTransaction(
  tx: Prisma.TransactionClient,
  passwordHash?: string,
): Promise<void> {
  await seedCanonicalDemo(tx, canonicalDemoData, passwordHash);
}

export async function seedDemo(): Promise<void> {
  if (!env.demoMode) {
    console.log('DEMO_MODE=false; demo seed skipped.');
    return;
  }
  if (!env.seedDemoPassword) {
    throw new Error('SEED_DEMO_PASSWORD is required when DEMO_MODE=true.');
  }

  const passwordHash = await hashPassword(env.seedDemoPassword);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: env.databaseUrl }),
  });
  try {
    await prisma.$transaction((tx) => seedDemoInTransaction(tx, passwordHash));
    console.log('Seed completed: 3 users, 2 sprints, 6 labels, 14 tasks.');
  } finally {
    await prisma.$disconnect();
  }
}

async function main(): Promise<void> {
  try {
    await seedDemo();
  } catch (error) {
    console.error('Seed failed.', error);
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  void main();
}
