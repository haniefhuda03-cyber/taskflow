import { currentScope } from './scope.js';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { env } from '../config/env.js';
import { TaskFlowException } from '../common/taskflow.exception.js';
import { parseWithZod } from '../common/validation.js';
import { SprintStatus, TaskStatus } from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import { seedCanonicalDemo } from '../../prisma/demo-seed.js';
import { canonicalDemoData } from '../../prisma/seed.js';

interface CurrentUser {
  id: string;
  role: 'OWNER' | 'MEMBER' | 'VIEWER';
  name?: string;
}

type TaskDto = {
  title: string;
  descriptionMd?: string;
  status?: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  storyPoints: number;
  dueDate?: string;
  sprintId?: string | null;
  assigneeId?: string | null;
  labelIds?: string[];
};

const sprintCreateSchema = z.object({
  name: z.string().min(1).max(120),
  goal: z.string().max(1000).nullable().optional(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  wipLimitInProgress: z.number().int().min(1).max(100).optional(),
}).strict();

const sprintUpdateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  goal: z.string().max(1000).nullable().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  wipLimitInProgress: z.number().int().min(1).max(100).optional(),
}).strict();

const labelSchema = z.object({
  name: z.string().min(1).max(50),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
}).strict();

const subtaskSchema = z.object({
  title: z.string().min(1).max(200),
  isCompleted: z.boolean().optional(),
}).strict();

const uuidSchema = z.string().uuid();

@Injectable()
export class DomainService {
  constructor(private readonly db: PrismaService) {}

  private get prisma(): Prisma.TransactionClient { return currentScope.getStore() ?? this.db; }
  private transaction<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
    const tx = currentScope.getStore();
    return tx ? run(tx) : this.db.$transaction(run);
  }

  private requireOwner(user: CurrentUser): void {
    if (user.role !== 'OWNER') {
      throw new TaskFlowException('FORBIDDEN_RESOURCE', 'Owner role is required.', 403);
    }
  }

  private requireRole(user: CurrentUser, ...roles: CurrentUser['role'][]): void {
    if (!roles.includes(user.role)) {
      throw new TaskFlowException('FORBIDDEN_RESOURCE', 'This action is forbidden.', 403);
    }
  }

  private async getTaskOrThrow(id: string) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: { sprint: true },
    });
    if (!task) {
      throw new TaskFlowException('TASK_NOT_FOUND', 'Task was not found.', 404);
    }
    return task;
  }

  private canUpdateTask(user: CurrentUser, task: { ownerId: string; assigneeId: string | null }): boolean {
    if (user.role === 'VIEWER') return false;
    return user.role === 'OWNER'
      || task.ownerId === user.id
      || task.assigneeId === user.id;
  }

  private async assertTaskMutable(user: CurrentUser, taskId: string) {
    const task = await this.getTaskOrThrow(taskId);
    if (task.deletedAt) {
      throw new TaskFlowException('TASK_ALREADY_DELETED', 'Task is already deleted.', 409);
    }
    if (task.sprint?.status === SprintStatus.COMPLETED) {
      throw new TaskFlowException(
        'SPRINT_ALREADY_COMPLETED',
        'Tasks in a completed sprint are immutable.',
        409,
      );
    }
    if (!this.canUpdateTask(user, task)) {
      throw new TaskFlowException('FORBIDDEN_RESOURCE', 'You cannot modify this task.', 403);
    }
    return task;
  }

  private async logActivity(tx: Prisma.TransactionClient, input: {
    taskId: string | null;
    taskCodeSnapshot: string;
    taskTitleSnapshot: string;
    actor: CurrentUser;
    action: string;
    beforeJson?: object | null;
    afterJson?: object | null;
    requestId: string;
  }) {
    await tx.taskActivityLog.create({
      data: {
        taskId: input.taskId,
        taskCodeSnapshot: input.taskCodeSnapshot,
        taskTitleSnapshot: input.taskTitleSnapshot,
        actorId: input.actor.id,
        actorNameSnapshot: input.actor.name ?? 'TaskFlow User',
        action: input.action,
        beforeJson: input.beforeJson ?? undefined,
        afterJson: input.afterJson ?? undefined,
        requestId: input.requestId,
      },
    });
  }

  async me(user: CurrentUser, requestId: string) {
    const record = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!record) {
      throw new TaskFlowException('AUTH_UNAUTHORIZED', 'Session user was not found.', 401);
    }
    return {
      data: {
        id: record.id,
        name: record.name,
        email: record.email,
        image: record.image,
        role: record.role,
      },
      requestId,
    };
  }

  async users(user: CurrentUser, requestId: string) {
    if (user.role === 'VIEWER') {
      const record = await this.prisma.user.findUnique({ where: { id: user.id } });
      return { data: record ? [{ id: record.id, name: record.name, image: record.image, role: record.role }] : [], requestId };
    }
    const users = await this.prisma.user.findMany({
      select: { id: true, name: true, image: true, role: true },
      orderBy: { name: 'asc' },
    });
    return { data: users, requestId };
  }

  async sprints(_user: CurrentUser, requestId: string) {
    const sprints = await this.prisma.sprint.findMany({
      where: { archivedAt: null },
      include: {
        tasks: {
          where: { deletedAt: null },
          select: { status: true, storyPoints: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    const data = sprints.map((sprint) => ({
      id: sprint.id,
      name: sprint.name,
      goal: sprint.goal,
      status: sprint.status,
      wipLimitInProgress: sprint.wipLimitInProgress,
      startDate: sprint.startDate,
      endDate: sprint.endDate,
      storyPointsDone: sprint.tasks
        .filter((task) => task.status === TaskStatus.DONE)
        .reduce((sum, task) => sum + task.storyPoints, 0),
      storyPointsTotal: sprint.tasks.reduce((sum, task) => sum + task.storyPoints, 0),
      wipCount: sprint.tasks.filter((task) => task.status === TaskStatus.IN_PROGRESS).length,
    }));
    return { data, requestId };
  }

  async createSprint(user: CurrentUser, body: unknown, requestId: string) {
    this.requireOwner(user);
    const dto = parseWithZod(sprintCreateSchema, body);
    const sprint = await this.prisma.sprint.create({
      data: {
        name: dto.name,
        goal: dto.goal,
        status: SprintStatus.PLANNED,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        wipLimitInProgress: dto.wipLimitInProgress ?? 3,
      },
    });
    return { data: sprint, requestId };
  }

  async updateSprint(user: CurrentUser, id: string, body: unknown, requestId: string) {
    this.requireOwner(user);
    const sprint = await this.prisma.sprint.findUnique({ where: { id } });
    if (!sprint || sprint.archivedAt) throw new TaskFlowException('SPRINT_NOT_FOUND', 'Sprint was not found.', 404);
    if (sprint.status === SprintStatus.COMPLETED) {
      throw new TaskFlowException('SPRINT_ALREADY_COMPLETED', 'Completed sprints are immutable.', 409);
    }
    const dto = parseWithZod(sprintUpdateSchema, body);
    const updated = await this.prisma.sprint.update({
      where: { id },
      data: {
        ...dto,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        endDate: dto.endDate ? new Date(dto.endDate) : undefined,
      },
    });
    return { data: updated, requestId };
  }

  async activateSprint(user: CurrentUser, id: string, requestId: string) {
    this.requireOwner(user);
    return this.transaction(async (tx) => {
      const sprint = await tx.sprint.findUnique({ where: { id } });
      if (!sprint || sprint.archivedAt) throw new TaskFlowException('SPRINT_NOT_FOUND', 'Sprint was not found.', 404);
      if (sprint.status === SprintStatus.COMPLETED) {
        throw new TaskFlowException('SPRINT_ALREADY_COMPLETED', 'Completed sprints are immutable.', 409);
      }
      const active = await tx.sprint.findFirst({ where: { status: SprintStatus.ACTIVE } });
      if (active && active.id !== id) {
        throw new TaskFlowException('SPRINT_ACTIVE_CONFLICT', 'Another sprint is already active.', 409);
      }
      const updated = await tx.sprint.update({
        where: { id },
        data: { status: SprintStatus.ACTIVE },
      });
      return { data: updated, requestId };
    });
  }

  async completeSprint(user: CurrentUser, id: string, body: unknown, requestId: string) {
    this.requireOwner(user);
    const schema = z.discriminatedUnion('carryOverTarget', [
      z.object({ carryOverTarget: z.literal('BACKLOG') }).strict(),
      z.object({
        carryOverTarget: z.literal('NEXT_SPRINT'),
        targetSprintId: uuidSchema,
      }).strict(),
    ]);
    const dto = parseWithZod(schema, body);
    return this.transaction(async (tx) => {
      const sprint = await tx.sprint.findUnique({ where: { id } });
      if (!sprint || sprint.archivedAt) throw new TaskFlowException('SPRINT_NOT_FOUND', 'Sprint was not found.', 404);
      if (sprint.status === SprintStatus.COMPLETED) {
        throw new TaskFlowException('SPRINT_ALREADY_COMPLETED', 'Completed sprints are immutable.', 409);
      }
      const incomplete = await tx.task.findMany({
        where: { sprintId: id, deletedAt: null, status: { not: TaskStatus.DONE } },
      });
      if (dto.carryOverTarget === 'BACKLOG') {
        for (const task of incomplete) {
          await tx.task.update({
            where: { id: task.id },
            data: { sprintId: null, status: TaskStatus.BACKLOG, updatedAt: new Date() },
          });
          await this.logActivity(tx, {
            taskId: task.id,
            taskCodeSnapshot: task.code,
            taskTitleSnapshot: task.title,
            actor: user,
            action: 'SPRINT_CARRY_OVER',
            beforeJson: { sprintId: id, status: task.status },
            afterJson: { sprintId: null, status: TaskStatus.BACKLOG },
            requestId,
          });
        }
      } else {
        const target = await tx.sprint.findUnique({ where: { id: dto.targetSprintId } });
        if (!target || target.status !== SprintStatus.PLANNED) {
          throw new TaskFlowException(
            'SPRINT_CARRY_OVER_INVALID',
            'Target sprint must be planned.',
            422,
          );
        }
        for (const task of incomplete) {
          const resetStatus =
            task.status === TaskStatus.IN_PROGRESS || task.status === TaskStatus.IN_REVIEW
              ? TaskStatus.TODO
              : task.status;
          await tx.task.update({
            where: { id: task.id },
            data: { sprintId: target.id, status: resetStatus },
          });
          await this.logActivity(tx, {
            taskId: task.id,
            taskCodeSnapshot: task.code,
            taskTitleSnapshot: task.title,
            actor: user,
            action: 'SPRINT_CARRY_OVER',
            beforeJson: { sprintId: id, status: task.status },
            afterJson: { sprintId: target.id, status: resetStatus },
            requestId,
          });
        }
      }
      const completed = await tx.sprint.update({
        where: { id },
        data: { status: SprintStatus.COMPLETED },
      });
      return { data: completed, requestId };
    });
  }

  async labels(requestId: string) {
    const data = await this.prisma.label.findMany({ orderBy: { name: 'asc' } });
    return { data, requestId };
  }

  async createLabel(user: CurrentUser, body: unknown, requestId: string) {
    this.requireOwner(user);
    const dto = parseWithZod(labelSchema, body);
    try {
      const data = await this.prisma.label.create({
        data: { name: dto.name, colorHex: dto.colorHex },
      });
      return { data, requestId };
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') {
        throw new TaskFlowException('LABEL_NAME_CONFLICT', 'Label name already exists.', 409);
      }
      throw error;
    }
  }

  async updateLabel(user: CurrentUser, id: string, body: unknown, requestId: string) {
    this.requireOwner(user);
    const dto = parseWithZod(labelSchema.partial(), body);
    const existing = await this.prisma.label.findUnique({ where: { id } });
    if (!existing) throw new TaskFlowException('LABEL_NOT_FOUND', 'Label was not found.', 404);
    try {
      const data = await this.prisma.label.update({ where: { id }, data: dto });
      return { data, requestId };
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') {
        throw new TaskFlowException('LABEL_NAME_CONFLICT', 'Label name already exists.', 409);
      }
      throw error;
    }
  }

  async deleteLabel(user: CurrentUser, id: string, requestId: string) {
    this.requireOwner(user);
    const existing = await this.prisma.label.findUnique({ where: { id } });
    if (!existing) throw new TaskFlowException('LABEL_NOT_FOUND', 'Label was not found.', 404);
    await this.prisma.label.delete({ where: { id } });
    return { data: null, requestId };
  }

  async tasks(
    user: CurrentUser,
    query: Record<string, string | undefined>,
    requestId: string,
  ) {
    const querySchema = z.object({
      status: z.string().optional(),
      priority: z.string().optional(),
      sprintId: z.union([z.literal('null'), z.string().uuid()]).optional(),
      assigneeId: z.string().uuid().optional(),
      label: z.string().optional(),
      search: z.string().optional(),
      includeDeleted: z.enum(['true', 'false']).optional(),
      sort: z.enum([
        'updatedAt:desc',
        'priority:desc',
        'dueDate:asc',
        'dueDate:desc',
        'position:asc',
      ]).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
    }).strict();
    const dto = parseWithZod(querySchema, query);

    const statuses = dto.status
      ? dto.status.split(',').filter((value) => value in TaskStatus)
      : undefined;
    const priorities = dto.priority ? dto.priority.split(',') : undefined;
    const where: Record<string, unknown> = {};
    if (statuses?.length) where.status = { in: statuses };
    if (priorities?.length) where.priority = { in: priorities };
    if (dto.sprintId === 'null') where.sprintId = null;
    if (dto.sprintId && dto.sprintId !== 'null') where.sprintId = dto.sprintId;
    if (dto.assigneeId) where.assigneeId = dto.assigneeId;
    if (dto.search) {
      where.OR = [
        { code: { contains: dto.search, mode: 'insensitive' } },
        { title: { contains: dto.search, mode: 'insensitive' } },
      ];
    }
    if (dto.label) {
      where.labels = { some: { label: { name: { equals: dto.label, mode: 'insensitive' } } } };
    }
    if (dto.includeDeleted !== 'true' || user.role !== 'OWNER') {
      where.deletedAt = null;
    }

    let orderBy: Record<string, unknown> = { position: 'asc' };
    if (dto.sort === 'updatedAt:desc') orderBy = { updatedAt: 'desc' };
    if (dto.sort === 'priority:desc') orderBy = { priority: 'desc' };
    if (dto.sort === 'dueDate:asc') orderBy = { dueDate: { sort: 'asc', nulls: 'last' } };
    if (dto.sort === 'dueDate:desc') orderBy = { dueDate: { sort: 'desc', nulls: 'last' } };
    if (dto.sort === 'position:asc') orderBy = { position: 'asc' };

    const [rows, totalItems] = await Promise.all([
      this.prisma.task.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true, role: true } },
          assignee: { select: { id: true, name: true, role: true } },
          labels: { include: { label: true } },
          subtasks: true,
        },
        orderBy,
        skip: (dto.page - 1) * dto.limit,
        take: dto.limit,
      }),
      this.prisma.task.count({ where }),
    ]);

    const activeSprint = await this.prisma.sprint.findFirst({ where: { status: SprintStatus.ACTIVE } });
    let wipExceeded = false;
    if (activeSprint) {
      const wipCount = await this.prisma.task.count({
        where: {
          sprintId: activeSprint.id,
          status: TaskStatus.IN_PROGRESS,
          deletedAt: null,
        },
      });
      wipExceeded = wipCount > activeSprint.wipLimitInProgress;
    }
    const data = rows.map((task) => ({
      id: task.id,
      code: task.code,
      title: task.title,
      status: task.status,
      priority: task.priority,
      storyPoints: task.storyPoints,
      position: task.position,
      dueDate: task.dueDate,
      sprintId: task.sprintId,
      owner: task.owner,
      assignee: task.assignee,
      labels: task.labels.map((entry) => entry.label),
      subtaskStats: {
        completed: task.subtasks.filter((subtask) => subtask.isCompleted).length,
        total: task.subtasks.length,
      },
      deletedAt: task.deletedAt,
    }));
    return {
      data,
      meta: {
        page: dto.page,
        limit: dto.limit,
        totalItems,
        totalPages: Math.ceil(totalItems / dto.limit),
        warnings: wipExceeded ? ['WIP_LIMIT_EXCEEDED'] : [],
      },
      requestId,
    };
  }

  async taskDetail(user: CurrentUser, id: string, requestId: string) {
    const task = await this.getTaskOrThrow(id);
    if (task.deletedAt && user.role !== 'OWNER') {
      throw new TaskFlowException('TASK_NOT_FOUND', 'Task was not found.', 404);
    }
    const full = await this.prisma.task.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, name: true, role: true } },
        assignee: { select: { id: true, name: true, role: true } },
        labels: { include: { label: true } },
        subtasks: { orderBy: { position: 'asc' } },
      },
    });
    if (!full) throw new TaskFlowException('TASK_NOT_FOUND', 'Task was not found.', 404);
    const activities = await this.prisma.taskActivityLog.findMany({
      where: { taskId: id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return {
      data: {
        ...full,
        labels: full.labels.map((entry) => entry.label),
        subtaskStats: {
          completed: full.subtasks.filter((subtask) => subtask.isCompleted).length,
          total: full.subtasks.length,
        },
        activities,
      },
      requestId,
    };
  }

  async createTask(user: CurrentUser, dto: TaskDto, requestId: string) {
    this.requireRole(user, 'OWNER', 'MEMBER');
    if (dto.status === TaskStatus.DONE || dto.status === TaskStatus.IN_PROGRESS || dto.status === TaskStatus.IN_REVIEW) {
      throw new TaskFlowException(
        'INVALID_STATUS_TRANSITION',
        'Only BACKLOG or TODO is allowed at creation.',
        422,
      );
    }
    const sprintId = dto.sprintId ?? null;
    let status: 'BACKLOG' | 'TODO' = dto.status ?? (sprintId ? 'TODO' : 'BACKLOG');
    if (!sprintId) status = 'BACKLOG';
    if (status === 'BACKLOG' && sprintId) {
      throw new TaskFlowException(
        'INVALID_STATUS_TRANSITION',
        'BACKLOG tasks must not belong to a sprint.',
        422,
      );
    }
    if (sprintId) {
      const sprint = await this.prisma.sprint.findUnique({ where: { id: sprintId } });
      if (!sprint || sprint.archivedAt) throw new TaskFlowException('SPRINT_NOT_FOUND', 'Sprint was not found.', 404);
      if (sprint.status === SprintStatus.COMPLETED) {
        throw new TaskFlowException('SPRINT_ALREADY_COMPLETED', 'Completed sprint mutations are forbidden.', 409);
      }
      if (status !== 'TODO') status = 'TODO';
    }

    return this.transaction(async (tx) => {
      const sequence = currentScope.getStore()
        ? await tx.$queryRaw<{ seq: number }[]>`UPDATE workspaces SET counter=counter+1 WHERE id=taskflow_scope() RETURNING counter as seq`
        : await tx.$queryRaw<{ seq: bigint }[]>`SELECT nextval('task_code_seq') AS seq`;
      const codeNumber = Number(sequence[0]?.seq);
      const code = `TSK-${codeNumber}`;
      const duplicate = await tx.task.findFirst({ where: { code } });
      if (duplicate) {
        throw new TaskFlowException('DUPLICATE_TASK_CODE', 'Task code already exists.', 409);
      }
      const maxPosition = await tx.task.aggregate({
        where: { sprintId, status, deletedAt: null },
        _max: { position: true },
      });
      const task = await tx.task.create({
        data: {
          code,
          title: dto.title,
          descriptionMd: dto.descriptionMd,
          status,
          priority: dto.priority,
          position: (maxPosition._max.position ?? 0) + 1000,
          storyPoints: dto.storyPoints,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          sprintId,
          ownerId: user.id,
          assigneeId: dto.assigneeId ?? null,
          labels: dto.labelIds?.length
            ? { create: dto.labelIds.map((labelId) => ({ labelId })) }
            : undefined,
        },
      });
      await this.logActivity(tx, {
        taskId: task.id,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'TASK_CREATED',
        beforeJson: null,
        afterJson: { status: task.status },
        requestId,
      });
      return { data: task, requestId };
    });
  }

  async updateTask(
    user: CurrentUser,
    id: string,
    dto: {
      title?: string;
      descriptionMd?: string | null;
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      storyPoints?: number;
      dueDate?: string | null;
      assigneeId?: string | null;
    },
    requestId: string,
  ) {
    const task = await this.assertTaskMutable(user, id);
    const before = {
      title: task.title,
      descriptionMd: task.descriptionMd,
      priority: task.priority,
      storyPoints: task.storyPoints,
      dueDate: task.dueDate,
      assigneeId: task.assigneeId,
    };
    const updated = await this.transaction(async (tx) => {
      const data: Record<string, unknown> = { ...dto };
      if (dto.dueDate !== undefined) {
        data.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
      }
      const result = await tx.task.update({ where: { id }, data });
      await this.logActivity(tx, {
        taskId: id,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: result.title,
        actor: user,
        action: 'TASK_UPDATED',
        beforeJson: before,
        afterJson: {
          title: result.title,
          descriptionMd: result.descriptionMd,
          priority: result.priority,
          storyPoints: result.storyPoints,
          dueDate: result.dueDate,
          assigneeId: result.assigneeId,
        },
        requestId,
      });
      return result;
    });
    return { data: updated, requestId };
  }

  async updateTaskStatus(
    user: CurrentUser,
    id: string,
    dto: {
      status: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
      sprintId?: string;
      beforeTaskId?: string;
      afterTaskId?: string;
      position?: number;
    },
    requestId: string,
  ) {
    const task = await this.assertTaskMutable(user, id);
    const allowed: Record<string, string[]> = {
      BACKLOG: ['BACKLOG', 'TODO'],
      TODO: ['BACKLOG', 'TODO', 'IN_PROGRESS'],
      IN_PROGRESS: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
      IN_REVIEW: ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'],
      DONE: ['TODO', 'IN_PROGRESS', 'DONE'],
    };
    if (!allowed[task.status]?.includes(dto.status)) {
      throw new TaskFlowException(
        'INVALID_STATUS_TRANSITION',
        `Transition from ${task.status} to ${dto.status} is not allowed.`,
        422,
      );
    }

    let targetSprintId = task.sprintId;
    if (dto.status === 'BACKLOG') targetSprintId = null;
    if (dto.status !== 'BACKLOG') {
      targetSprintId = dto.sprintId ?? task.sprintId;
      if (!targetSprintId) {
        throw new TaskFlowException(
          'INVALID_STATUS_TRANSITION',
          'Non-BACKLOG tasks must belong to a sprint.',
          422,
        );
      }
      const sprint = await this.prisma.sprint.findUnique({ where: { id: targetSprintId } });
      if (!sprint || sprint.archivedAt) throw new TaskFlowException('SPRINT_NOT_FOUND', 'Sprint was not found.', 404);
      if (sprint.status === SprintStatus.COMPLETED) {
        throw new TaskFlowException('SPRINT_ALREADY_COMPLETED', 'Completed sprint mutations are forbidden.', 409);
      }
    }

    const data = await this.transaction(async (tx) => {
      let position = dto.position ?? task.position;
      if (dto.beforeTaskId || dto.afterTaskId) {
        const neighborId = dto.beforeTaskId ?? dto.afterTaskId;
        if (neighborId) {
          const neighbor = await tx.task.findUnique({ where: { id: neighborId } });
          if (neighbor) {
            if (dto.beforeTaskId) {
              const previous = await tx.task.findFirst({
                where: {
                  sprintId: targetSprintId,
                  status: dto.status,
                  position: { lt: neighbor.position },
                  deletedAt: null,
                  id: { not: id },
                },
                orderBy: { position: 'desc' },
              });
              position = previous
                ? Math.floor((previous.position + neighbor.position) / 2)
                : neighbor.position - 500;
            } else {
              const following = await tx.task.findFirst({
                where: {
                  sprintId: targetSprintId,
                  status: dto.status,
                  position: { gt: neighbor.position },
                  deletedAt: null,
                  id: { not: id },
                },
                orderBy: { position: 'asc' },
              });
              position = following
                ? Math.floor((neighbor.position + following.position) / 2)
                : neighbor.position + 500;
            }
          }
        }
      }

      const updated = await tx.task.update({
        where: { id },
        data: {
          status: dto.status,
          sprintId: targetSprintId,
          position,
        },
      });
      await this.logActivity(tx, {
        taskId: id,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: task.status === dto.status ? 'TASK_REORDERED' : 'STATUS_CHANGED',
        beforeJson: { status: task.status, sprintId: task.sprintId, position: task.position },
        afterJson: { status: dto.status, sprintId: targetSprintId, position },
        requestId,
      });

      const columnTasks = await tx.task.findMany({
        where: {
          sprintId: targetSprintId,
          status: dto.status,
          deletedAt: null,
        },
        orderBy: { position: 'asc' },
      });
      const gaps = columnTasks
        .map((item, index) => index === 0 ? 1000 : item.position - columnTasks[index - 1].position)
        .some((gap) => gap < 2);
      if (gaps) {
        for (const [index, item] of columnTasks.entries()) {
          await tx.task.update({
            where: { id: item.id },
            data: { position: (index + 1) * 1000 },
          });
        }
      }
      return updated;
    });

    let wipExceeded = false;
    if (targetSprintId) {
      const sprint = await this.prisma.sprint.findUnique({ where: { id: targetSprintId } });
      if (sprint) {
        const wipCount = await this.prisma.task.count({
          where: {
            sprintId: targetSprintId,
            status: TaskStatus.IN_PROGRESS,
            deletedAt: null,
          },
        });
        wipExceeded = wipCount > sprint.wipLimitInProgress;
      }
    }
    return {
      data,
      meta: { warnings: wipExceeded ? ['WIP_LIMIT_EXCEEDED'] : [] },
      requestId,
    };
  }

  async deleteTask(
    user: CurrentUser,
    id: string,
    permanent: boolean,
    requestId: string,
  ) {
    const task = await this.getTaskOrThrow(id);
    if (permanent) {
      if (user.role !== 'OWNER') {
        throw new TaskFlowException(
          'FORBIDDEN_HARD_DELETE',
          'Only an owner can permanently delete a task.',
          403,
        );
      }
    } else {
      if (!this.canUpdateTask(user, task) || task.ownerId !== user.id) {
        if (user.role !== 'OWNER') {
          throw new TaskFlowException('FORBIDDEN_RESOURCE', 'You cannot delete this task.', 403);
        }
      }
    }
    if (task.sprint?.status === SprintStatus.COMPLETED) {
      throw new TaskFlowException('SPRINT_ALREADY_COMPLETED', 'Completed sprint tasks are immutable.', 409);
    }
    if (permanent) {
      await this.transaction(async (tx) => {
        await this.logActivity(tx, {
          taskId: null,
          taskCodeSnapshot: task.code,
          taskTitleSnapshot: task.title,
          actor: user,
          action: 'TASK_HARD_DELETED',
          beforeJson: { code: task.code, deletedAt: task.deletedAt },
          afterJson: null,
          requestId,
        });
        await tx.task.delete({ where: { id } });
      });
      return { data: null, requestId };
    }
    if (task.deletedAt) {
      throw new TaskFlowException('TASK_ALREADY_DELETED', 'Task is already deleted.', 409);
    }
    const deletedAt = new Date();
    const data = await this.transaction(async (tx) => {
      const updated = await tx.task.update({ where: { id }, data: { deletedAt } });
      await this.logActivity(tx, {
        taskId: id,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'TASK_SOFT_DELETED',
        beforeJson: { deletedAt: null },
        afterJson: { deletedAt },
        requestId,
      });
      return updated;
    });
    return { data: { id: data.id, code: data.code, deletedAt }, requestId };
  }

  async restoreTask(user: CurrentUser, id: string, requestId: string) {
    this.requireOwner(user);
    const task = await this.getTaskOrThrow(id);
    if (!task.deletedAt) {
      throw new TaskFlowException('TASK_NOT_DELETED', 'Task is not deleted.', 409);
    }
    const originalSprint = task.sprintId
      ? await this.prisma.sprint.findUnique({ where: { id: task.sprintId } })
      : null;
    const fallbackToBacklog = originalSprint?.status === SprintStatus.COMPLETED;
    const data = await this.transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id },
        data: {
          deletedAt: null,
          ...(fallbackToBacklog
            ? { sprintId: null, status: TaskStatus.BACKLOG }
            : {}),
        },
      });
      await this.logActivity(tx, {
        taskId: id,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'TASK_RESTORED',
        beforeJson: {
          deletedAt: task.deletedAt,
          sprintId: task.sprintId,
          status: task.status,
        },
        afterJson: {
          deletedAt: null,
          sprintId: updated.sprintId,
          status: updated.status,
        },
        requestId,
      });
      return updated;
    });
    return {
      data,
      meta: {
        warnings: fallbackToBacklog
          ? ['RESTORED_TO_BACKLOG_FROM_COMPLETED_SPRINT']
          : [],
      },
      requestId,
    };
  }

  async attachLabel(
    user: CurrentUser,
    taskId: string,
    labelId: string,
    requestId: string,
  ) {
    const task = await this.assertTaskMutable(user, taskId);
    const label = await this.prisma.label.findUnique({ where: { id: labelId } });
    if (!label) throw new TaskFlowException('LABEL_NOT_FOUND', 'Label was not found.', 404);
    const existing = await this.prisma.taskLabel.findUnique({
      where: { taskId_labelId: { taskId, labelId } },
    });
    if (existing) return { data: existing, requestId };
    const data = await this.transaction(async (tx) => {
      const attached = await tx.taskLabel.create({ data: { taskId, labelId } });
      await this.logActivity(tx, {
        taskId,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'LABEL_ATTACHED',
        beforeJson: null,
        afterJson: { labelId, labelName: label.name },
        requestId,
      });
      return attached;
    });
    return { data, requestId };
  }

  async detachLabel(
    user: CurrentUser,
    taskId: string,
    labelId: string,
    requestId: string,
  ) {
    const task = await this.assertTaskMutable(user, taskId);
    const existing = await this.prisma.taskLabel.findUnique({
      where: { taskId_labelId: { taskId, labelId } },
    });
    if (!existing) return { data: null, requestId };
    await this.transaction(async (tx) => {
      await tx.taskLabel.delete({
        where: { taskId_labelId: { taskId, labelId } },
      });
      await this.logActivity(tx, {
        taskId,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'LABEL_DETACHED',
        beforeJson: { labelId },
        afterJson: null,
        requestId,
      });
    });
    return { data: null, requestId };
  }

  async createSubtask(
    user: CurrentUser,
    taskId: string,
    body: unknown,
    requestId: string,
  ) {
    const task = await this.assertTaskMutable(user, taskId);
    const dto = parseWithZod(subtaskSchema, body);
    const count = await this.prisma.subtask.count({ where: { taskId } });
    if (count >= 20) {
      throw new TaskFlowException('SUBTASK_LIMIT_EXCEEDED', 'A task can have at most 20 subtasks.', 422);
    }
    const data = await this.transaction(async (tx) => {
      const max = await tx.subtask.aggregate({
        where: { taskId },
        _max: { position: true },
      });
      const subtask = await tx.subtask.create({
        data: {
          taskId,
          title: dto.title,
          isCompleted: dto.isCompleted ?? false,
          position: (max._max.position ?? 0) + 1000,
        },
      });
      await this.logActivity(tx, {
        taskId,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'SUBTASK_ADDED',
        beforeJson: null,
        afterJson: { subtaskId: subtask.id, title: subtask.title, isCompleted: subtask.isCompleted },
        requestId,
      });
      return subtask;
    });
    return { data, requestId };
  }

  async updateSubtask(
    user: CurrentUser,
    taskId: string,
    subId: string,
    body: unknown,
    requestId: string,
  ) {
    const task = await this.assertTaskMutable(user, taskId);
    const dto = parseWithZod(subtaskSchema.partial(), body);
    const subtask = await this.prisma.subtask.findFirst({
      where: { id: subId, taskId },
    });
    if (!subtask) throw new TaskFlowException('SUBTASK_NOT_FOUND', 'Subtask was not found.', 404);
    const data = await this.transaction(async (tx) => {
      const updated = await tx.subtask.update({ where: { id: subId }, data: dto });
      await this.logActivity(tx, {
        taskId,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'SUBTASK_UPDATED',
        beforeJson: { title: subtask.title, isCompleted: subtask.isCompleted },
        afterJson: { title: updated.title, isCompleted: updated.isCompleted },
        requestId,
      });
      return updated;
    });
    return { data, requestId };
  }

  async deleteSubtask(
    user: CurrentUser,
    taskId: string,
    subId: string,
    requestId: string,
  ) {
    const task = await this.assertTaskMutable(user, taskId);
    const subtask = await this.prisma.subtask.findFirst({
      where: { id: subId, taskId },
    });
    if (!subtask) throw new TaskFlowException('SUBTASK_NOT_FOUND', 'Subtask was not found.', 404);
    await this.transaction(async (tx) => {
      await tx.subtask.delete({ where: { id: subId } });
      await this.logActivity(tx, {
        taskId,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actor: user,
        action: 'SUBTASK_DELETED',
        beforeJson: { subtaskId: subtask.id, title: subtask.title, isCompleted: subtask.isCompleted },
        afterJson: null,
        requestId,
      });
    });
    return { data: null, requestId };
  }

  async taskActivities(
    id: string,
    query: Record<string, string | undefined>,
    requestId: string,
  ) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const [data, totalItems] = await Promise.all([
      this.prisma.taskActivityLog.findMany({
        where: { taskId: id },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.taskActivityLog.count({ where: { taskId: id } }),
    ]);
    return {
      data,
      meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
      requestId,
    };
  }

  async activities(
    query: Record<string, string | undefined>,
    requestId: string,
  ) {
    const page = Math.max(1, Number(query.page ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20) || 20));
    const where: Record<string, unknown> = {};
    if (query.taskCode) {
      where.taskCodeSnapshot = { contains: query.taskCode, mode: 'insensitive' };
    }
    if (query.taskId) where.taskId = query.taskId;
    if (query.actorId) where.actorId = query.actorId;
    if (query.action) where.action = query.action;
    const [data, totalItems] = await Promise.all([
      this.prisma.taskActivityLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.taskActivityLog.count({ where }),
    ]);
    return {
      data,
      meta: { page, limit, totalItems, totalPages: Math.ceil(totalItems / limit) },
      requestId,
    };
  }

  async demoReset(user: CurrentUser, requestId: string) {
    if (!env.demoMode) {
      throw new TaskFlowException('DEMO_MODE_DISABLED', 'Demo mode is disabled.', 404);
    }
    this.requireOwner(user);
    if (currentScope.getStore()) throw new TaskFlowException('DEMO_MODE_DISABLED', 'Demo mode is disabled.', 404);
    await this.transaction(async (tx) => {
      await tx.taskActivityLog.deleteMany();
      await tx.taskLabel.deleteMany();
      await tx.subtask.deleteMany();
      await tx.task.deleteMany();
      await tx.sprint.deleteMany();
      await tx.label.deleteMany();
      await seedCanonicalDemo(tx, canonicalDemoData);
    });
    return { data: { reset: true, nextTaskCode: 'TSK-115' }, requestId };
  }
}
