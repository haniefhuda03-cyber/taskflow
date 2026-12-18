import {
  Injectable,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { TaskFlowException } from './taskflow.exception.js';

interface AuthenticatedRequest extends Request {
  user?: { id?: unknown; role?: unknown } | null;
}

@Injectable()
export class AuthenticatedGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (
      !request.user ||
      typeof request.user.id !== 'string' ||
      typeof request.user.role !== 'string'
    ) {
      throw new TaskFlowException(
        'AUTH_UNAUTHORIZED',
        'Authentication is required.',
        401,
      );
    }
    return true;
  }
}
