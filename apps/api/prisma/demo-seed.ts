import { Prisma } from '../src/generated/prisma/client.js';

export interface DemoSeedUser {
  id: string;
  name: string;
  email: string;
  role: 'OWNER' | 'MEMBER' | 'VIEWER';
}

export interface DemoSeedSprint {
  id: string;
  name: string;
  goal: string;
  status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
  wipLimitInProgress: number;
  startDate: Date;
  endDate: Date;
}

export interface DemoSeedLabel {
  id: string;
  name: string;
  colorHex: string;
}

export interface DemoSeedTask {
  number: number;
  code: string;
  sprintId: string | null;
  status: 'BACKLOG' | 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  storyPoints: number;
  ownerId: string;
  assigneeId: string | null;
  title: string;
  labelNames: string[];
  subtasks: { title: string; isCompleted: boolean }[];
}

export interface DemoSeedData {
  ownerId: string;
  users: DemoSeedUser[];
  sprints: DemoSeedSprint[];
  labels: DemoSeedLabel[];
  tasks: DemoSeedTask[];
}

export async function seedCanonicalDemo(
  tx: Prisma.TransactionClient,
  seed: DemoSeedData,
  passwordHash?: string,
): Promise<void> {
  const workspaceId = '00000000-0000-4000-8000-000000000001';
  await tx.workspace.upsert({ where: { id: workspaceId }, update: {}, create: { id: workspaceId, name: 'Sandbox', timeZone: 'Asia/Jakarta' } });
  const subtaskIdPrefix = '55555555-5555-4555-8555-55555555';
  const activityIdPrefix = '66666666-6666-4666-8666-66666666';
  const accountIdPrefix = '77777777-7777-4777-8777-77777777';
  const labelByName = new Map(seed.labels.map((label) => [label.name, label]));

  for (const user of seed.users) {
    await tx.user.upsert({
      where: { id: user.id },
      create: { ...user, emailVerified: true },
      update: { ...user, emailVerified: true },
    });
  }

  if (passwordHash) {
    for (const [index, user] of seed.users.entries()) {
      const accountId = `${accountIdPrefix}${String(index + 1).padStart(4, '0')}`;
      const accountData = {
        id: accountId,
        accountId: user.id,
        providerId: 'credential',
        userId: user.id,
        password: passwordHash,
      };
      await tx.account.upsert({
        where: { id: accountId },
        create: accountData,
        update: accountData,
      });
    }
  }

  for (const sprint of seed.sprints) {
    await tx.sprint.upsert({
      where: { id: sprint.id },
      create: sprint,
      update: sprint,
    });
  }

  for (const label of seed.labels) {
    await tx.label.upsert({
      where: { id: label.id },
      create: label,
      update: label,
    });
  }

  for (const task of seed.tasks) {
    const taskId = `44444444-4444-4444-8444-444444444${task.number}`;
    const taskData = {
      id: taskId,
      code: task.code,
      title: task.title,
      descriptionMd:
        task.number === 104
          ? 'Ensure MEMBER can only update tasks where owner_id or assignee_id matches current session user.'
          : null,
      status: task.status,
      priority: task.priority,
      position: (task.number - 101) * 1000,
      storyPoints: task.storyPoints,
      dueDate: task.number === 104 ? new Date('2026-12-19T17:00:00.000Z') : null,
      sprintId: task.sprintId,
      ownerId: task.ownerId,
      assigneeId: task.assigneeId,
      deletedAt: null,
      ...(task.number === 104
        ? {
            createdAt: new Date('2026-12-08T02:15:00.000Z'),
            updatedAt: new Date('2026-12-17T09:42:00.000Z'),
          }
        : {}),
    };

    await tx.task.upsert({
      where: { id: taskId },
      create: taskData,
      update: taskData,
    });

    for (const [index, subtask] of task.subtasks.entries()) {
      const id = `${subtaskIdPrefix}${String(task.number).slice(-3)}${index + 1}`;
      const subtaskData = {
        id,
        taskId,
        title: subtask.title,
        isCompleted: subtask.isCompleted,
        position: (index + 1) * 1000,
      };
      await tx.subtask.upsert({
        where: { id },
        create: subtaskData,
        update: subtaskData,
      });
    }

    for (const labelName of task.labelNames) {
      const label = labelByName.get(labelName);
      if (!label) {
        throw new Error(`Unknown seed label: ${labelName}.`);
      }
      const taskLabel = { taskId, labelId: label.id };
      await tx.taskLabel.upsert({
        where: { taskId_labelId: taskLabel },
        create: taskLabel,
        update: {},
      });
    }

    for (let index = 0; index < 2; index += 1) {
      const activityNumber = (task.number - 100) * 2 + index + 1;
      const id = `${activityIdPrefix}${String(activityNumber).padStart(4, '0')}`;
      const actor = seed.users.find((user) => user.id === task.ownerId);
      if (!actor) {
        throw new Error(`Unknown task owner for ${task.code}.`);
      }
      const createdAt = new Date(Date.UTC(2026, 11, 1 + task.number - 100, index * 6));
      const activityData = {
        id,
        taskId,
        taskCodeSnapshot: task.code,
        taskTitleSnapshot: task.title,
        actorId: actor.id,
        actorNameSnapshot: actor.name,
        action: index === 0 ? 'TASK_CREATED' : 'STATUS_CHANGED',
        beforeJson: index === 0 ? {} : { status: 'TODO' },
        afterJson: { status: task.status },
        requestId: `seed-${task.code.toLowerCase()}-${index + 1}`,
        createdAt,
      };
      await tx.taskActivityLog.upsert({
        where: { id },
        create: activityData,
        update: activityData,
      });
    }
  }

  const task109 = seed.tasks.find((task) => task.number === 109);
  const owner = seed.users.find((user) => user.id === seed.ownerId);
  if (!task109 || !owner) {
    throw new Error('Canonical demo seed data is incomplete.');
  }
  const detachedLog = {
    id: `${activityIdPrefix}0901`,
    taskId: null,
    taskCodeSnapshot: task109.code,
    taskTitleSnapshot: task109.title,
    actorId: seed.ownerId,
    actorNameSnapshot: owner.name,
    action: 'TASK_HARD_DELETED',
    beforeJson: {
      code: task109.code,
      deletedAt: '2026-12-18T05:10:00.000Z',
    },
    afterJson: Prisma.JsonNull,
    requestId: 'req_01j9k8m8f0e4',
    createdAt: new Date('2026-12-18T05:12:00.000Z'),
  };
  await tx.taskActivityLog.upsert({
    where: { id: detachedLog.id },
    create: detachedLog,
    update: detachedLog,
  });

  await tx.$queryRaw`
    SELECT setval(
      'task_code_seq',
      GREATEST(
        114,
        COALESCE((SELECT MAX(NULLIF(split_part(code, '-', 2), '')::integer) FROM tasks), 0),
        COALESCE((SELECT MAX(NULLIF(regexp_replace(task_code_snapshot, '[^0-9]', '', 'g'), '')::integer) FROM task_activity_logs), 0)
      ),
      true
    )
  `;
}
