import test from 'node:test';
import assert from 'node:assert/strict';
import { clock, dueWindow } from './time.js';
import { reportEmail } from './report-email.js';
import type { PrismaService } from '../prisma/prisma.service.js';

test('Bug reports identify the account and only direct replies to verified mailboxes', () => {
  const reporter = { name: 'Alex\nSmith', email: 'alex@example.com', emailVerified: true };
  const report = reportEmail('123', { reporter, title: 'Cannot save' });
  assert.equal(report.replyTo, reporter.email);
  assert.match(report.text, /Reporter: Alex Smith\nAccount email: alex@example.com/);
  const pending = reportEmail('123', { reporter: { ...reporter, emailVerified: false } });
  assert.equal(pending.replyTo, undefined);
  assert.match(pending.text, /alex@example.com\nEmail unverified/);
  assert.equal(reportEmail('123', { reporter: { ...reporter, email: 'invalid' } }).replyTo, undefined);
  assert.equal(reportEmail('123', { title: 'Legacy report' }).replyTo, undefined);
});

test('Time zones resolve the correct local day and hour, including daylight saving', () => {
  const time = new Date('2026-12-18T17:30:00Z');
  assert.deepEqual(clock(time, 'Asia/Jakarta'), { day: '2026-12-19', hour: 0 });
  assert.deepEqual(clock(time, 'UTC'), { day: '2026-12-18', hour: 17 });
  assert.equal(
    clock(new Date('2026-07-01T12:00:00Z'), 'America/New_York').hour,
    8,
  );
  assert.equal(
    clock(new Date('2026-12-01T12:00:00Z'), 'America/New_York').hour,
    7,
  );
});
test('Due windows are bounded and exclude completed intervals', () => {
  const now = new Date('2026-12-18T10:00:00Z');
  assert.equal(dueWindow(null, now), null);
  assert.equal(dueWindow(now, now), null);
  assert.equal(dueWindow(new Date(+now + 36e5), now), '1 hour');
  assert.equal(dueWindow(new Date(+now + 36e5), now, true), '24 hours');
  assert.equal(dueWindow(new Date(+now + 86400000), now), '24 hours');
  assert.equal(dueWindow(new Date(+now + 86400001), now), null);
});

test('a scan shares sprint reads but rechecks each membership before writing', async () => {
  // This spec runs in its own node:test process, without a database or a mail provider.
  Object.assign(process.env, {
    DATABASE_URL: 'postgresql://localhost/test', REDIS_URL: 'redis://localhost',
    PORT: '4000', CORS_ORIGINS: 'http://localhost:3000', DEMO_MODE: 'false',
    BETTER_AUTH_URL: 'http://localhost:4000', BETTER_AUTH_SECRET: 'x'.repeat(32),
    RESEND_API_KEY: '', MAIL_FROM: '', RESEND_TEST_RECIPIENT: '',
  });
  const { Reminders } = await import('./reminders.js');
  const now = new Date('2026-12-18T10:00:00Z');
  const member = (id: string, workspaceId: string, enabled = true) => ({
    id, timeZone: 'UTC', devices: [], personalTasks: [], assignedTasks: [],
    preferences: [{ scope: 'all', settings: { enabled } }],
    memberships: [{ workspaceId, workspace: { timeZone: 'UTC' } }],
  });
  const userId = (n: number) => '11111111-1111-4111-8111-' + String(n).padStart(12, '0');
  const first = '88888888-8888-4888-8888-888888888001';
  const second = '88888888-8888-4888-8888-888888888002';
  const pages = [
    Array.from({ length: 50 }, (_, i) => member(userId(i), first, false)),
    [member(userId(111111111001), first), member(userId(111111111002), first),
      member(userId(111111111003), second)],
  ];
  let reads = 0;
  const writes: { userId: string; workspaceId: string; title: string }[] = [];
  const db = {
    user: {
      findMany: ({ where }: { where: { id: { gt?: string } } }) => {
        assert.equal(where.id.gt, pages.length === 2 ? undefined : userId(49));
        return pages.shift();
      },
    },
    sprint: {
      findMany: ({ where }: { where: { workspaceId: { in: string[] } } }) => {
        reads++;
        assert.deepEqual(where.workspaceId.in, [first, second]);
        return [first, second].map((workspaceId, i) => ({
          workspaceId, id: '22222222-2222-4222-8222-22222222200' + (4 + i),
          name: 'Sprint ' + (4 + i), endDate: new Date(+now + 3600000),
        }));
      },
    },
    notification: {
      findMany: () => [],
      createMany: ({ data }: { data: typeof writes }) => writes.push(...data),
    },
    $queryRaw: (_sql: TemplateStringsArray, id: string) => id === userId(111111111002) ? [] : [{ id }],
    $transaction: (run: (tx: unknown) => Promise<void>) => run(db),
  };
  await new Reminders(db as unknown as PrismaService).scan(now);
  assert.equal(reads, 1);
  assert.equal(pages.length, 0);
  assert.deepEqual(writes.map(({ userId, workspaceId, title }) => [userId, workspaceId, title]), [
    [userId(111111111001), first, 'Sprint 4 ends within 24 hours.'],
    [userId(111111111003), second, 'Sprint 5 ends within 24 hours.'],
  ]);
});
