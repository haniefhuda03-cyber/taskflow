import { ZodError, type ZodType } from 'zod';
import { TaskFlowException } from './taskflow.exception.js';

export function parseWithZod<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = (result.error as ZodError).issues.map((issue) => ({
      field: issue.path.join('.') || 'request',
      issue: issue.message,
    }));
    throw new TaskFlowException(
      'VALIDATION_ERROR',
      'Request payload validation failed.',
      400,
      details,
    );
  }
  return result.data;
}
