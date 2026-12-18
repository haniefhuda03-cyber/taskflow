import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  AbilityFactory,
  type UserRole,
} from './ability.factory.js';
import { CHECK_POLICIES_KEY, type PolicyHandler } from './check-policies.decorator.js';
import { env } from '../config/env.js';

interface AuthenticatedRequest extends Request {
  user?: {
    id?: unknown;
    role?: unknown;
  } | null;
}

const roles = new Set<UserRole>(['OWNER', 'MEMBER', 'VIEWER']);

@Injectable()
export class PoliciesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly abilityFactory: AbilityFactory,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const handlers = this.reflector.getAllAndOverride<PolicyHandler[]>(
      CHECK_POLICIES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!handlers?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user || typeof user.id !== 'string' || typeof user.role !== 'string') {
      throw new UnauthorizedException('A valid authenticated user is required.');
    }
    if (!roles.has(user.role as UserRole)) {
      throw new ForbiddenException('The authenticated user has an unsupported role.');
    }

    const ability = this.abilityFactory.create(
      { id: user.id, role: user.role as UserRole },
      env.demoMode,
    );
    if (!handlers.every((handler) => handler(ability))) {
      throw new ForbiddenException('The authenticated user is not authorized for this action.');
    }
    return true;
  }
}
