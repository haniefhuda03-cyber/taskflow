import { AsyncLocalStorage } from 'node:async_hooks';
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { lastValueFrom, from } from 'rxjs';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TaskFlowException } from '../common/taskflow.exception.js';
import { env } from '../config/env.js';

export type Tx = Prisma.TransactionClient;
export type SessionRequest = Request & {
  user: { id: string; role: string; name: string; email: string };
};
export const currentScope = new AsyncLocalStorage<Tx>();
export function deny(message = 'Workspace access denied.'): never {
  throw new TaskFlowException('FORBIDDEN_RESOURCE', message, 403);
}
export function missing(message = 'Item not found.'): never {
  throw new TaskFlowException('TASK_NOT_FOUND', message, 404);
}
export function conflict(message: string): never {
  throw new TaskFlowException('VALIDATION_ERROR', message, 409);
}
export async function requireMember(
  tx: Tx,
  userId: string,
  workspaceId: string,
  owner = false,
) {
  if (!z.uuid().safeParse(workspaceId).success) deny();
  const [member] = await tx.$queryRaw<
    { role: 'OWNER' | 'MEMBER' | 'VIEWER' }[]
  >`
    SELECT role FROM memberships WHERE user_id=${userId}::uuid AND workspace_id=${workspaceId}::uuid AND NOT suspended FOR SHARE`;
  if (!member || (owner && member.role !== 'OWNER')) deny();
  return member.role;
}

export async function restrict(tx: Tx, userId: string, workspaceId?: string) {
  await tx.$queryRaw`SELECT set_config('app.user_id',${userId},true), set_config('app.workspace_id',${workspaceId ?? '00000000-0000-4000-8000-000000000000'},true)`;
  await tx.$executeRaw`SET LOCAL ROLE taskflow_tenant`;
}

@Injectable()
export class WorkspaceInterceptor implements NestInterceptor {
  constructor(private readonly db: PrismaService) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<SessionRequest>();
    const explicit = request.params.workspaceId;
    if (Array.isArray(explicit)) deny();
    if (!explicit && (env.demoMode || request.path.endsWith('/demo/reset')))
      return next.handle();
    return from(
      this.db.$transaction(async (tx) => {
        const userId = request.user.id;
        const options = explicit
          ? []
          : await tx.membership.findMany({
              where: { userId, suspended: false },
              take: 2,
            });
        const workspaceId =
          explicit ??
          (options.length === 1
            ? options[0].workspaceId
            : deny('Choose a workspace first.'));
        if (!z.uuid().safeParse(workspaceId).success) deny();
        // Serialize changes with membership removal and sprint archival.
        if (request.method !== 'GET')
          await tx.$queryRaw`SELECT id FROM workspaces WHERE id=${workspaceId}::uuid FOR UPDATE`;
        const role = await requireMember(tx, userId, workspaceId);
        request.user = { ...request.user, role };
        await restrict(tx, userId, workspaceId);
        const roles = new Map(
          (await tx.membership.findMany()).map((m) => [m.userId, m.role]),
        );
        if (request.body?.assigneeId && !roles.has(request.body.assigneeId))
          deny('Choose an active workspace member.');
        const ids = request.body?.labelIds;
        if (
          Array.isArray(ids) &&
          ids.every((id) => z.uuid().safeParse(id).success) &&
          (await tx.label.count({ where: { id: { in: ids } } })) !== ids.length
        )
          deny('Choose labels from this workspace.');
        const result = await currentScope.run(tx, () =>
          lastValueFrom(next.handle()),
        );
        function project(value: unknown) {
          if (!value || typeof value !== 'object' || value instanceof Date)
            return;
          if ('role' in value && 'id' in value && typeof value.id === 'string')
            value.role = roles.get(value.id) ?? 'VIEWER';
          Object.values(value).forEach(project);
        }
        project(result);
        return result;
      }),
    );
  }
}
