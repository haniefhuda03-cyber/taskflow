import { createHmac, randomBytes } from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { verifyPassword } from 'better-auth/crypto';
import { z } from 'zod';
import { AuthenticatedGuard } from '../common/authenticated.guard.js';
import { TaskFlowException } from '../common/taskflow.exception.js';
import { parseWithZod as parse } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { env, timeZoneSchema } from '../config/env.js';
import {
  conflict,
  deny,
  missing,
  requireMember,
  type SessionRequest,
  type Tx,
} from './scope.js';
import { canSendTo, mail, mailTestMode } from './mail.js';

const name = z.string().trim().min(1).max(80);
const identity = z.strictObject({
  name,
  description: z.string().trim().max(400).default(''),
  timeZone: timeZoneSchema.default(env.serverZone),
});
const role = z.enum(['MEMBER', 'VIEWER']);
const password = z.string().min(1).max(128);
const publicWorkspace = {
  id: true,
  name: true,
  image: true,
  description: true,
  timeZone: true,
  codeEnabled: true,
};
export const digest = (value: string) =>
  createHmac('sha256', env.betterAuthSecret).update(value).digest('hex');

export async function reauth(tx: Tx, userId: string, password: string) {
  const credential = await tx.account.findFirst({
    where: { userId, providerId: 'credential' },
  });
  if (
    !credential?.password ||
    !(await verifyPassword({ hash: credential.password, password }))
  )
    deny('Check your current password.');
}
async function detach(tx: Tx, workspaceId: string, userId: string) {
  const owner = await tx.membership.findFirstOrThrow({
    where: { workspaceId, role: 'OWNER' },
  });
  await tx.task.updateMany({
    where: { workspaceId, ownerId: userId },
    data: { ownerId: owner.userId },
  });
  await tx.task.updateMany({
    where: { workspaceId, assigneeId: userId },
    data: { assigneeId: null },
  });
  await tx.notification.deleteMany({ where: { workspaceId, userId } });
  await tx.preference.deleteMany({ where: { scope: workspaceId, userId } });
  const { email } = await tx.user.findUniqueOrThrow({ where: { id: userId } });
  await tx.invitation.deleteMany({ where: { workspaceId, email } });
}

@Controller('api/v1')
@UseGuards(AuthenticatedGuard)
export class WorkspacesController {
  constructor(
    private readonly db: PrismaService,
    private readonly redis: RedisService,
  ) {}
  private manage<T>(
    req: SessionRequest,
    action: string,
    run: (tx: Tx, workspaceId: string, userId: string) => Promise<T>,
    owner = true,
  ) {
    const workspaceId = parse(z.uuid(), req.params.workspaceId);
    const userId = req.user.id;
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM workspaces WHERE id=${workspaceId}::uuid FOR UPDATE`;
      await requireMember(tx, userId, workspaceId, owner);
      const data = await run(tx, workspaceId, userId);
      await tx.auditEvent.create({
        data: {
          action,
          workspaceId,
          actorId: userId,
          subject: String(req.params.id ?? ''),
        },
      });
      return { data };
    });
  }
  @Get('me')
  async me(@Req() req: SessionRequest) {
    const data = await this.db.user.findUniqueOrThrow({
      where: { id: req.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        image: true,
        timeZone: true,
        memberships: {
          where: { suspended: false },
          select: { role: true, workspace: { select: publicWorkspace } },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });
    return {
      data: {
        ...data,
        serverTime: new Date(),
        serverZone: env.serverZone,
        mailEnabled: canSendTo(data.email),
        mailTestMode,
        pushKey: process.env.VAPID_PRIVATE_KEY
          ? process.env.VAPID_PUBLIC_KEY
          : null,
      },
    };
  }
  @Patch('me')
  async profile(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(
      z.strictObject({ name, timeZone: timeZoneSchema }),
      body,
    );
    await this.db.user.update({ where: { id: req.user.id }, data });
    return { data };
  }
  @Delete('me')
  async close(@Req() req: SessionRequest, @Body() body: unknown) {
    const { password: pass } = parse(z.strictObject({ password }), body);
    const userId = req.user.id;
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId}::uuid FOR UPDATE`;
      await reauth(tx, userId, pass);
      if (await tx.membership.count({ where: { userId, role: 'OWNER' } }))
        conflict('Transfer or delete your workspaces first.');
      for (const { workspaceId } of await tx.task.findMany({
        where: { ownerId: userId },
        distinct: ['workspaceId'],
        select: { workspaceId: true },
      })) {
        const owner = await tx.membership.findFirstOrThrow({
          where: { workspaceId, role: 'OWNER' },
        });
        await tx.task.updateMany({
          where: { workspaceId, ownerId: userId },
          data: { ownerId: owner.userId },
        });
      }
      await tx.invitation.deleteMany({ where: { email: req.user.email } });
      await tx.user.delete({ where: { id: userId } });
      return { data: { closed: true } };
    });
  }
  @Get('workspaces')
  async list(@Req() req: SessionRequest) {
    return {
      data: await this.db.membership.findMany({
        where: { userId: req.user.id, suspended: false },
        select: { role: true, workspace: { select: publicWorkspace } },
      }),
    };
  }
  @Post('workspaces')
  async create(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(identity, body);
    return {
      data: await this.db.workspace.create({
        data: {
          ...data,
          memberships: { create: { role: 'OWNER', userId: req.user.id } },
        },
        select: publicWorkspace,
      }),
    };
  }
  @Patch('workspaces/:workspaceId')
  update(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(identity, body);
    return this.manage(req, 'workspace.updated', (tx, id) =>
      tx.workspace.update({ where: { id }, data, select: publicWorkspace }),
    );
  }
  @Delete('workspaces/:workspaceId')
  remove(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(z.strictObject({ name, password }), body);
    return this.manage(req, 'workspace.deleted', async (tx, id, userId) => {
      await reauth(tx, userId, data.password);
      if (
        !(await tx.workspace.deleteMany({ where: { id, name: data.name } }))
          .count
      )
        conflict('Type the exact workspace name.');
      await tx.preference.deleteMany({ where: { scope: id } });
      return { id };
    });
  }
  @Post('workspaces/:workspaceId/join-code')
  code(@Req() req: SessionRequest, @Body() body: unknown) {
    const { action } = parse(
      z.strictObject({ action: z.enum(['reset', 'enable', 'disable']) }),
      body,
    );
    return this.manage(req, 'code.' + action, async (tx, id) => {
      const current = await tx.workspace.findUniqueOrThrow({ where: { id } });
      const code =
        action === 'reset' || (action === 'enable' && !current.codeHash)
          ? randomBytes(8).toString('hex').toUpperCase()
          : null;
      await tx.workspace.update({
        where: { id },
        data: {
          codeEnabled: action !== 'disable',
          codeHash: code ? digest(code) : undefined,
        },
      });
      return { code, enabled: action !== 'disable' };
    });
  }
  @Post('workspaces/join')
  async join(@Req() req: SessionRequest, @Body() body: unknown) {
    const { code, password: pass } = parse(
      z.strictObject({
        code: z.string().trim().min(8).max(128),
        password: password.optional(),
      }),
      body,
    );
    const userId = req.user.id;
    try {
      await this.redis.ping();
      const n = await this.redis
        .getClient()
        .eval(
          "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],600) end; return n",
          { keys: ['join:' + userId], arguments: [] },
        );
      if (Number(n) > 10)
        throw new TaskFlowException(
          'RATE_LIMIT_EXCEEDED',
          'Wait ten minutes before trying another code.',
          429,
        );
    } catch (e) {
      if (e instanceof TaskFlowException) throw e;
      throw new TaskFlowException(
        'SERVICE_UNAVAILABLE',
        'Please try again shortly.',
        503,
      );
    }
    return this.db.$transaction(async (tx) => {
      const codeHash = digest(code.toUpperCase());
      const invite = await tx.invitation.findUnique({
        where: { digest: digest(code) },
      });
      const workspaceId =
        invite?.workspaceId ??
        (
          await tx.workspace.findUnique({
            where: { codeHash, codeEnabled: true },
          })
        )?.id;
      if (!workspaceId) deny('This code is invalid, disabled or expired.');
      await tx.$queryRaw`SELECT id FROM workspaces WHERE id=${workspaceId}::uuid FOR UPDATE`;
      const workspace = await tx.workspace.findUnique({
        where: { id: workspaceId },
      });
      if (!workspace) deny();
      const member = await tx.membership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId } },
      });
      if (member?.suspended) deny();
      if (invite) {
        const account = await tx.user.findUniqueOrThrow({
          where: { id: userId },
        });
        if (
          !account.emailVerified ||
          account.email.toLowerCase() !== invite.email
        )
          deny('Verify the invited email address first.');
        if (
          !(
            await tx.invitation.deleteMany({
              where: {
                id: invite.id,
                digest: digest(code),
                expiresAt: { gt: new Date() },
              },
            })
          ).count
        )
          deny('This invitation has expired.');
      } else if (!workspace.codeEnabled || workspace.codeHash !== codeHash)
        deny('This code is no longer active.');
      const access = invite?.role ?? 'VIEWER';
      if (access === 'OWNER') {
        if (!member || member.role === 'OWNER' || !pass)
          deny('Confirm ownership with your current password.');
        await reauth(tx, userId, pass);
        await tx.membership.updateMany({
          where: { workspaceId, role: 'OWNER' },
          data: { role: 'MEMBER' },
        });
        await tx.membership.update({
          where: { workspaceId_userId: { workspaceId, userId } },
          data: { role: 'OWNER' },
        });
        await tx.invitation.deleteMany({ where: { workspaceId } });
        await tx.workspace.update({
          where: { id: workspaceId },
          data: { codeEnabled: false, codeHash: null },
        });
      } else {
        if (member) conflict('You already belong to this workspace.');
        await tx.membership.create({
          data: { userId, workspaceId, role: access },
        });
      }
      await tx.auditEvent.create({
        data: { workspaceId, actorId: userId, action: 'joined.' + access },
      });
      return { data: { id: workspaceId, role: access } };
    });
  }
  @Get('workspaces/:workspaceId/members')
  async members(@Req() req: SessionRequest, @Param('workspaceId') id: string) {
    return this.db.$transaction(async (tx) => {
      const owner = (await requireMember(tx, req.user.id, id)) === 'OWNER';
      return {
        data: await tx.membership.findMany({
          where: { workspaceId: id, suspended: owner ? undefined : false },
          include: {
            user: { select: { name: true, image: true, email: owner } },
          },
          orderBy: { joinedAt: 'asc' },
        }),
      };
    });
  }
  @Patch('workspaces/:workspaceId/members/:id')
  change(
    @Req() req: SessionRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const userId = parse(z.uuid(), raw);
    const data = parse(
      z.union([
        z.strictObject({ role }),
        z.strictObject({ suspended: z.boolean() }),
      ]),
      body,
    );
    return this.manage(req, 'member.changed', async (tx, workspaceId) => {
      if (
        !(
          await tx.membership.updateMany({
            where: { workspaceId, userId, role: { not: 'OWNER' } },
            data,
          })
        ).count
      )
        deny();
      if ('suspended' in data && data.suspended)
        await detach(tx, workspaceId, userId);
      else {
        const prefs = await tx.preference.findMany({
          where: { userId, scope: { in: ['all', workspaceId] } },
        });
        const allowed = prefs.every((p) => {
          const settings = p.settings as {
            access?: boolean;
            enabled?: boolean;
          };
          return settings.access !== false && settings.enabled !== false;
        });
        if (allowed)
          await tx.notification.create({
            data: {
              userId,
              workspaceId,
              category: 'access',
              title: 'Your workspace access changed.',
              dedupe: crypto.randomUUID(),
            },
          });
      }
      return data;
    });
  }
  @Delete('workspaces/:workspaceId/members/:id')
  leave(@Req() req: SessionRequest, @Param('id') raw: string) {
    const userId = parse(z.uuid(), raw);
    return this.manage(
      req,
      'member.removed',
      async (tx, workspaceId) => {
        if (
          !(
            await tx.membership.deleteMany({
              where: { workspaceId, userId, role: { not: 'OWNER' } },
            })
          ).count
        )
          deny('Owners must transfer ownership first.');
        await detach(tx, workspaceId, userId);
        if (userId !== req.user.id)
          await tx.workspace.update({
            where: { id: workspaceId },
            data: { codeHash: null, codeEnabled: false },
          });
        return { userId };
      },
      userId !== req.user.id,
    );
  }
  @Get('workspaces/:workspaceId/invitations')
  async invites(@Req() req: SessionRequest, @Param('workspaceId') id: string) {
    return this.db.$transaction(async (tx) => {
      await requireMember(tx, req.user.id, id, true);
      return {
        data: await tx.invitation.findMany({
          where: { workspaceId: id, expiresAt: { gt: new Date() } },
          select: { id: true, email: true, role: true, expiresAt: true },
        }),
      };
    });
  }
  @Post('workspaces/:workspaceId/invitations')
  async invite(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(
      z.strictObject({
        email: z.email().toLowerCase(),
        role: z.enum(['OWNER', 'MEMBER', 'VIEWER']),
        password: password.optional(),
      }),
      body,
    );
    const token = randomBytes(32).toString('base64url');
    const email = data.email;
    const result = await this.manage(
      req,
      'invite.created',
      async (tx, workspaceId, userId) => {
        if (!canSendTo(email))
          throw new TaskFlowException(
            'SERVICE_UNAVAILABLE',
            'Email delivery is not configured.',
            503,
          );
        const member = await tx.membership.findFirst({
          where: { workspaceId, user: { email } },
        });
        if (data.role === 'OWNER') {
          if (
            !data.password ||
            !member ||
            member.suspended ||
            member.userId === userId
          )
            deny('Choose an active member and confirm your password.');
          await reauth(tx, userId, data.password);
          await tx.invitation.deleteMany({
            where: { workspaceId, role: 'OWNER' },
          });
        } else if (member) conflict('This account has already joined.');
        await tx.invitation.deleteMany({ where: { workspaceId, email } });
        const expiresAt = new Date(Date.now() + 7 * 86400000);
        return tx.invitation.create({
          data: {
            email,
            workspaceId,
            role: data.role,
            expiresAt,
            digest: digest(token),
          },
          select: { id: true, expiresAt: true },
        });
      },
    );
    try {
      await mail(
        email,
        'TaskFlow workspace invitation',
        'You have been invited as ' +
          data.role.toLowerCase() +
          '. Verify your email and accept within 7 days. ' +
          new URL(env.betterAuthUrl).origin +
          '/members#join=' +
          token,
        result.data.id,
      );
    } catch (error) {
      await this.db.invitation.deleteMany({ where: { id: result.data.id } });
      throw error;
    }
    return result;
  }
  @Delete('workspaces/:workspaceId/invitations/:id')
  revoke(@Req() req: SessionRequest, @Param('id') raw: string) {
    const id = parse(z.uuid(), raw);
    return this.manage(req, 'invite.revoked', async (tx, workspaceId) => {
      if (
        !(await tx.invitation.deleteMany({ where: { id, workspaceId } })).count
      )
        missing();
      return { id };
    });
  }
  @Delete('workspaces/:workspaceId/sprints/:id')
  archive(@Req() req: SessionRequest, @Param('id') raw: string) {
    const id = parse(z.uuid(), raw);
    return this.manage(req, 'sprint.archived', async (tx, workspaceId) => {
      if (
        !(
          await tx.sprint.updateMany({
            where: { id, workspaceId, archivedAt: null },
            data: { status: 'COMPLETED', archivedAt: new Date() },
          })
        ).count
      )
        missing();
      await tx.task.updateMany({
        where: { workspaceId, sprintId: id, status: { not: 'DONE' } },
        data: { sprintId: null, status: 'BACKLOG' },
      });
      return { id };
    });
  }
}
