import { Resend } from 'resend';
import { env } from '../config/env.js';
import { TaskFlowException } from '../common/taskflow.exception.js';

const resend = env.mailKey && env.mailFrom ? new Resend(env.mailKey) : null;
export const canMail = !!resend;
export const mailTestMode = Boolean(env.mailTestRecipient);
export const reportRecipient = 'haniefhuda03@gmail.com';
export function canSendTo(address: string) {
  return canMail && (!env.mailTestRecipient || address.toLowerCase() === env.mailTestRecipient);
}
export async function mail(
  to: string,
  subject: string,
  text: string,
  key?: string,
  screenshot?: string,
  replyTo?: string,
) {
  if (!resend || !canSendTo(to))
    throw new TaskFlowException(
      'SERVICE_UNAVAILABLE',
      'Email delivery is not configured on this server.',
      503,
    );
  const result = await resend.emails.send(
    {
      from: env.mailFrom,
      to,
      replyTo,
      subject,
      text,
      attachments: screenshot
        ? [{ filename: 'screenshot.webp', content: screenshot }]
        : undefined,
    },
    { idempotencyKey: key, signal: AbortSignal.timeout(10000) },
  );
  if (result.error || !result.data?.id)
    throw new TaskFlowException(
      'SERVICE_UNAVAILABLE',
      'Email delivery failed. Please try again.',
      503,
    );
  return result.data.id;
}
