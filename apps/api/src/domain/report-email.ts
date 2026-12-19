import { z } from 'zod';

const contact = z.object({
  name: z.string(),
  email: z.email(),
  emailVerified: z.boolean(),
});

export function reportEmail(id: string, payload: Record<string, unknown>) {
  const { reporter, screenshot, ...details } = payload;
  const account = contact.safeParse(reporter).data;
  const name = account?.name.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ').trim();
  const replyTo = account?.emailVerified ? account.email : undefined;
  const identity = account
    ? [
        'Reporter: ' + (name || 'TaskFlow user'),
        'Account email: ' + account.email,
        replyTo ? 'Email verified. Reply to contact the reporter.' :
          'Email unverified. Confirm ownership before sharing account information.',
      ]
    : ['Reporter contact unavailable.'];
  const text = [
    'TaskFlow bug report ' + id,
    ...identity,
    '',
    'Category: ' + details.category,
    'Severity: ' + details.severity,
    '',
    'Title', details.title,
    '',
    'What happened', details.description,
    '',
    'Steps to reproduce', details.steps,
    '',
    'Expected result', details.expected,
  ].join('\n');
  return { text, replyTo, screenshot: typeof screenshot === 'string' ? screenshot : undefined };
}
