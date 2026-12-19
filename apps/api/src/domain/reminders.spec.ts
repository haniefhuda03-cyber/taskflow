import test from 'node:test';
import assert from 'node:assert/strict';
import { clock, dueWindow } from './time.js';
import { reportEmail } from './report-email.js';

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
