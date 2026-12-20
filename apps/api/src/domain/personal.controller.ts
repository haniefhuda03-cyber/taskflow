import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthenticatedGuard } from '../common/authenticated.guard.js';
import { parseWithZod as parse } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  conflict,
  missing,
  requireMember,
  restrict,
  type SessionRequest,
  type Tx,
} from './scope.js';

const text = z.string().trim().max(5000).default('');
const task = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: text,
  category: z.string().trim().max(48).default(''),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).default('TODO'),
  dueDate: z.iso.datetime().nullable().default(null),
  remind: z.boolean().default(true),
  checklist: z
    .array(
      z.strictObject({
        title: z.string().trim().min(1).max(200),
        done: z.boolean(),
      }),
    )
    .max(100)
    .default([]),
});
const journal = z
  .strictObject({
    day: z.iso.date(),
    title: z.string().trim().max(160).default(''),
    accomplishments: text,
    blockers: text,
    plans: text,
    notes: text,
    taskIds: z.array(z.uuid()).max(50).default([]),
    submitted: z.boolean(),
    version: z.number().int().nonnegative(),
  })
  .refine(
    (v) => !v.submitted || v.accomplishments.length > 0,
    'Describe what you accomplished.',
  );
const journalPaths = ['me/logbooks', 'workspaces/:workspaceId/logbooks'];

@Controller('api/v1')
@UseGuards(AuthenticatedGuard)
export class PersonalController {
  constructor(private readonly db: PrismaService) {}
  private scope<T>(
    req: SessionRequest,
    run: (
      tx: Tx,
      userId: string,
      workspaceId: string | null,
      owner: boolean,
    ) => Promise<T>,
  ) {
    const userId = req.user.id;
    const workspaceId =
      req.params.workspaceId === undefined
        ? null
        : parse(z.uuid(), req.params.workspaceId);
    return this.db.$transaction(async (tx) => {
      const owner = workspaceId
        ? (await requireMember(tx, userId, workspaceId)) === 'OWNER'
        : false;
      await restrict(tx, userId, workspaceId ?? undefined);
      return { data: await run(tx, userId, workspaceId, owner) };
    });
  }
  @Get('me/tasks')
  tasks(@Req() req: SessionRequest) {
    return this.scope(req, (tx, userId) =>
      tx.personalTask.findMany({
        where: { userId },
        orderBy: [{ dueDate: 'asc' }, { updatedAt: 'desc' }],
      }),
    );
  }
  @Post('me/tasks')
  create(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(task, body);
    return this.scope(req, (tx, userId) =>
      tx.personalTask.create({ data: { ...data, userId } }),
    );
  }
  @Patch('me/tasks/:id')
  edit(
    @Req() req: SessionRequest,
    @Param('id') raw: string,
    @Body() body: unknown,
  ) {
    const id = parse(z.uuid(), raw);
    const data = parse(
      z.union([
        task,
        z.strictObject({ status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']) }),
        z.strictObject({ restore: z.literal(true) }),
      ]),
      body,
    );
    return this.scope(req, async (tx, userId) => {
      const restore = 'restore' in data;
      const result = await tx.personalTask.updateMany({
        where: { id, userId, deletedAt: restore ? { not: null } : null },
        data: 'restore' in data ? { deletedAt: null } : data,
      });
      if (!result.count) missing();
      return tx.personalTask.findFirst({ where: { id, userId } });
    });
  }
  @Delete('me/tasks/:id')
  remove(
    @Req() req: SessionRequest,
    @Param('id') raw: string,
    @Query('permanent') permanent?: string,
  ) {
    const id = parse(z.uuid(), raw);
    return this.scope(req, async (tx, userId) => {
      const result =
        permanent === 'true'
          ? await tx.personalTask.deleteMany({
              where: { id, userId, deletedAt: { not: null } },
            })
          : await tx.personalTask.updateMany({
              where: { id, userId, deletedAt: null },
              data: { deletedAt: new Date() },
            });
      if (!result.count) missing();
      return { id };
    });
  }
  @Get(['me/logbook-tasks', 'workspaces/:workspaceId/logbook-tasks'])
  choices(@Req() req: SessionRequest, @Query('search') raw?: string) {
    const search = parse(z.string().trim().max(200).default(''), raw);
    return this.scope(req, async (tx, userId, workspaceId) => {
      const contains = { contains: search, mode: 'insensitive' as const };
      const args = {
        take: 100,
        orderBy: { updatedAt: 'desc' as const },
        select: { id: true, title: true, status: true },
      };
      if (workspaceId)
        return tx.task.findMany({
          ...args,
          where: {
            workspaceId,
            deletedAt: null,
            OR: [{ title: contains }, { code: contains }],
          },
          select: { ...args.select, code: true },
        });
      return tx.personalTask.findMany({
        ...args,
        where: { userId, deletedAt: null, title: contains },
      });
    });
  }
  @Get(journalPaths)
  list(@Req() req: SessionRequest, @Query('day') raw?: string) {
    const day = parse(z.iso.date().optional(), raw);
    return this.scope(req, async (tx, userId, workspaceId, owner) => {
      const entries = await tx.logbook.findMany({
        where: {
          workspaceId,
          day,
          OR: [{ userId }, ...(owner ? [{ submitted: true }] : [])],
        },
        include: { user: { select: { name: true } } },
        orderBy: { day: 'desc' },
      });
      const linkedIds = [...new Set(entries.flatMap((entry) => entry.taskIds))];
      const linked = !linkedIds.length ? [] : workspaceId
        ? await tx.task.findMany({
            where: { workspaceId, id: { in: linkedIds }, deletedAt: null },
            select: { id: true, title: true, code: true },
          })
        : await tx.personalTask.findMany({
            where: { userId, id: { in: linkedIds }, deletedAt: null },
            select: { id: true, title: true },
          });
      const roster =
        owner && workspaceId
          ? await tx.membership.findMany({
              where: { workspaceId, suspended: false },
              select: { userId: true, user: { select: { name: true } } },
            })
          : [];
      return {
        entries: entries.map((entry) =>
          entry.userId === userId ? entry : { ...entry, revisions: [] },
        ),
        roster,
        linked,
      };
    });
  }
  @Post(journalPaths)
  save(@Req() req: SessionRequest, @Body() body: unknown) {
    const { version, ...data } = parse(journal, body);
    return this.scope(req, async (tx, userId, workspaceId) => {
      if (data.submitted && !data.title)
        data.title = 'Daily entry · ' + data.day;
      const scope = { userId, workspaceId, day: data.day };
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${JSON.stringify(scope)},0))`;
      const old = await tx.logbook.findFirst({ where: scope });
      if ((old?.version ?? 0) !== version)
        conflict('This entry changed in another tab. Reload before saving.');
      const id = { in: data.taskIds };
      const count = workspaceId
        ? await tx.task.count({ where: { workspaceId, id, deletedAt: null } })
        : await tx.personalTask.count({
            where: { userId, id, deletedAt: null },
          });
      if (count !== data.taskIds.length)
        missing('A linked task is unavailable.');
      if (!old)
        return tx.logbook.create({ data: { ...data, userId, workspaceId } });
      const revisions = Array.isArray(old.revisions)
        ? old.revisions.slice(-19)
        : [];
      if (old.submitted)
        revisions.push({
          title: old.title,
          accomplishments: old.accomplishments,
          blockers: old.blockers,
          notes: old.notes,
          plans: old.plans,
          taskIds: old.taskIds,
          version: old.version,
          at: old.updatedAt.toISOString(),
        });
      return tx.logbook.update({
        where: { id: old.id, userId, version },
        data: { ...data, version: { increment: 1 }, revisions },
      });
    });
  }
  @Delete(['me/logbooks/:id', 'workspaces/:workspaceId/logbooks/:id'])
  deleteEntry(@Req() req: SessionRequest, @Param('id') raw: string) {
    const id = parse(z.uuid(), raw);
    return this.scope(req, async (tx, userId, workspaceId) => {
      if (
        !(await tx.logbook.deleteMany({ where: { id, userId, workspaceId } }))
          .count
      )
        missing();
      return { id };
    });
  }
}
