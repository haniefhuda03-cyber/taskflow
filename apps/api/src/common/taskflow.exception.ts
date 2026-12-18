import { HttpException, HttpStatus } from '@nestjs/common';

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_QUERY_PARAM'
  | 'AUTH_UNAUTHORIZED'
  | 'AUTH_SESSION_EXPIRED'
  | 'FORBIDDEN_RESOURCE'
  | 'FORBIDDEN_HARD_DELETE'
  | 'TASK_NOT_FOUND'
  | 'SPRINT_NOT_FOUND'
  | 'LABEL_NOT_FOUND'
  | 'SUBTASK_NOT_FOUND'
  | 'DEMO_MODE_DISABLED'
  | 'SPRINT_ACTIVE_CONFLICT'
  | 'SPRINT_ALREADY_COMPLETED'
  | 'LABEL_NAME_CONFLICT'
  | 'TASK_ALREADY_DELETED'
  | 'TASK_NOT_DELETED'
  | 'DUPLICATE_TASK_CODE'
  | 'INVALID_STATUS_TRANSITION'
  | 'SUBTASK_LIMIT_EXCEEDED'
  | 'SPRINT_CARRY_OVER_INVALID'
  | 'RATE_LIMIT_EXCEEDED'
  | 'INTERNAL_SERVER_ERROR'
  | 'SERVICE_UNAVAILABLE';

export class TaskFlowException extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    statusCode: HttpStatus,
    public readonly details: unknown[] = [],
  ) {
    super(
      { code, message, details, statusCode },
      statusCode,
    );
  }
}
