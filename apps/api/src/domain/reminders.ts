import { clock, dueWindow } from './time.js';
import {
  Injectable,
  Logger,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import push from 'web-push';
import { env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { canSendTo, mail, reportRecipient } from './mail.js';
import { reportEmail } from './report-email.js';

type Settings = {
  enabled?: boolean;
  push?: boolean;
  personal?: boolean;
  team?: boolean;
  sprint?: boolean;
  logbook?: boolean;
  access?: boolean;
  quiet?: boolean;
};
type Category = Exclude<keyof Settings, 'enabled' | 'push' | 'quiet'>;
const reference = 'mailto:haniefhuda03@gmail.com';
@Injectable()
export class Reminders implements OnModuleInit, OnModuleDestroy {
  private queue?: Queue;
  private worker?: Worker;
  private readonly logger = new Logger(Reminders.name);
  constructor(private readonly db: PrismaService) {}
  async onModuleInit() {
    // Netlify invokes the same jobs on a schedule, without polling Redis.
    if (env.demoMode || process.env.NODE_ENV === 'test' || process.env.TASKFLOW_RUNTIME === 'netlify') return;
    const url = new URL(env.redisUrl);
    const connection = {
      host: url.hostname,
      port: Number(url.port || 6379),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      db: Number(url.pathname.slice(1) || 0),
      ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    };
    this.queue = new Queue('taskflow-reminders', { connection });
    this.worker = new Worker(
      'taskflow-reminders',
      async () => {
        await Promise.all([this.tickets(), this.scan(new Date())]);
      },
      { connection, concurrency: 1 },
    );
    const log = () =>
      this.logger.warn('Background delivery unavailable. Retrying.');
    this.queue.on('error', log);
    this.worker.on('error', log);
    this.worker.on('failed', log);
    void this.queue
      .upsertJobScheduler(
        'check-deadlines',
        { every: 60000 },
        { name: 'scan', opts: { removeOnComplete: true, removeOnFail: 10 } },
      )
      .catch(log);
  }
  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }
  async tickets() {
    if (!canSendTo(reportRecipient)) return;
    const tickets = await this.db.bugReport.findMany({
      where: { state: 'pending', nextAttemptAt: { lte: new Date() } },
      orderBy: { nextAttemptAt: 'asc' },
      take: 10,
    });
    for (const ticket of tickets) {
      // Only one worker may claim a ticket. A crash releases the lease automatically.
      const claim = await this.db.bugReport.updateMany({
        where: { id: ticket.id, state: 'pending', attempts: ticket.attempts, nextAttemptAt: { lte: new Date() } },
        data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + 120000) },
      });
      if (!claim.count) continue;
      try {
        const payload = ticket.details;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload))
          throw new Error('Invalid report details.');
        const message = reportEmail(ticket.id, payload);
        const providerId = await mail(
          reportRecipient,
          'TaskFlow bug report ' + ticket.id,
          message.text,
          ticket.id,
          message.screenshot,
          message.replyTo,
        );
        // Drop temporary contact details and the image after provider acceptance.
        const details = { ...payload };
        delete details.screenshot;
        delete details.reporter;
        await this.db.bugReport.updateMany({
          where: { id: ticket.id },
          data: { state: 'sent', providerId, details },
        });
      } catch {
        const delayMinutes = 2 ** Math.min(ticket.attempts, 6);
        await this.db.bugReport.updateMany({
          where: { id: ticket.id, state: 'pending', attempts: ticket.attempts + 1 },
          data: { nextAttemptAt: new Date(Date.now() + delayMinutes * 60000) },
        });
        this.logger.warn('Bug report delivery pending.');
      }
    }
  }
  async scan(now: Date) {
    const soon = new Date(+now + 86400000);
    const batchSize = 50;
    let cursor: string | undefined;
    for (;;) {
      const users = await this.db.user.findMany({
        orderBy: { id: 'asc' },
        take: batchSize,
        where: { id: { gt: cursor } },
        select: {
          id: true,
          timeZone: true,
          preferences: true,
          devices: true,
          memberships: {
            where: { suspended: false },
            select: {
              workspaceId: true,
              workspace: { select: { timeZone: true } },
            },
          },
          personalTasks: {
            where: {
              status: { not: 'DONE' },
              remind: true,
              deletedAt: null,
              dueDate: { gt: now, lte: soon },
            },
            select: { id: true, dueDate: true, title: true },
          },
          assignedTasks: {
            where: {
              status: { not: 'DONE' },
              deletedAt: null,
              dueDate: { gt: now, lte: soon },
            },
            select: { id: true, workspaceId: true, dueDate: true, title: true },
          },
        },
      });
      if (!users.length) break;
      cursor = users[users.length - 1].id;
      const recipients = users.flatMap((user) => {
        const personal = clock(now, user.timeZone ?? env.serverZone);
        const settings = (scope: string) =>
          (user.preferences.find((p) => p.scope === scope)?.settings ??
            {}) as Settings;
        const base = settings('all');
        if (
          base.enabled === false ||
          (base.quiet !== false && (personal.hour >= 22 || personal.hour < 7))
        )
          return [];
        return [{ user, personal, settings, base }];
      });
      // Share the read across members, then recheck membership in emit's transaction.
      const workspaceIds = new Set(recipients.flatMap(({ user }) =>
        user.memberships.map((membership) => membership.workspaceId),
      ));
      const sprints = workspaceIds.size
        ? await this.db.sprint.findMany({
            where: {
              workspaceId: { in: [...workspaceIds] },
              status: 'ACTIVE',
              endDate: { gt: now, lte: soon },
            },
            select: { id: true, workspaceId: true, name: true, endDate: true },
          })
        : [];
      for (const { user, personal, settings, base } of recipients) {
        const userId = user.id;
        const pending = new Set<string>();
        const emit = async (
          workspaceId: string | null,
          category: Category,
          key: string,
          title: string,
        ) => {
          const prefs = workspaceId ? settings(workspaceId) : {};
          if (
            prefs.enabled === false ||
            prefs[category] === false ||
            base[category] === false
          )
            return;
          const dedupe = [userId, workspaceId, category, key].join(':');
          pending.add(dedupe);
          await this.db.$transaction(async (tx) => {
            if (
              workspaceId &&
              !(
                await tx.$queryRaw<
                  unknown[]
                >`SELECT user_id FROM memberships WHERE user_id=${userId}::uuid AND workspace_id=${workspaceId}::uuid AND NOT suspended FOR SHARE`
              ).length
            )
              return;
            await tx.notification.createMany({
              data: [
                {
                  userId,
                  workspaceId,
                  category,
                  title,
                  dedupe,
                  pushState:
                    base.push && prefs.push !== false ? 'pending' : 'off',
                },
              ],
              skipDuplicates: true,
            });
          });
        };
        const log = async (
          workspaceId: string | null,
          stamp: ReturnType<typeof clock>,
        ) => {
          if (
            stamp.hour >= 17 &&
            !(await this.db.logbook.count({
              where: { userId, workspaceId, day: stamp.day, submitted: true },
            }))
          ) {
            await emit(
              workspaceId,
              'logbook',
              stamp.day,
              'Your ' +
                (workspaceId ? 'workspace' : 'personal') +
                ' logbook is still open for ' +
                stamp.day +
                '.',
            );
          }
        };
        await log(null, personal);
        for (const task of user.personalTasks)
          await emit(
            null,
            'personal',
            task.id +
              task.dueDate!.toISOString() +
              dueWindow(task.dueDate, now),
            task.title + ' is due within ' + dueWindow(task.dueDate, now) + '.',
          );
        for (const { workspaceId, workspace } of user.memberships) {
          await log(workspaceId, clock(now, workspace.timeZone));
          for (const task of user.assignedTasks.filter(
            (t) => t.workspaceId === workspaceId,
          ))
            await emit(
              workspaceId,
              'team',
              task.id +
                task.dueDate!.toISOString() +
                dueWindow(task.dueDate, now),
              task.title +
                ' is due within ' +
                dueWindow(task.dueDate, now) +
                '.',
            );
          for (const sprint of sprints.filter((s) => s.workspaceId === workspaceId))
            await emit(
              workspaceId,
              'sprint',
              sprint.id + sprint.endDate.toISOString(),
              sprint.name + ' ends within 24 hours.',
            );
        }
        const alerts = await this.db.notification.findMany({
          where: { userId, read: false, dismissed: false },
        });
        for (const alert of alerts) {
          if (alert.category !== 'access' && !pending.has(alert.dedupe)) {
            await this.db.notification.updateMany({
              where: { id: alert.id },
              data: { dismissed: true, pushState: 'off' },
            });
            continue;
          }
          if (
            alert.pushState !== 'pending' ||
            !base.push ||
            !process.env.VAPID_PUBLIC_KEY ||
            !process.env.VAPID_PRIVATE_KEY
          )
            continue;
          if (alert.workspaceId && settings(alert.workspaceId).push === false)
            continue;
          let retry = false;
          for (const device of user.devices) {
            try {
              await push.sendNotification(
                {
                  endpoint: device.endpoint,
                  keys: device.keys as { p256dh: string; auth: string },
                },
                JSON.stringify({ tag: alert.id }),
                {
                  TTL: 900,
                  vapidDetails: {
                    subject: reference,
                    publicKey: process.env.VAPID_PUBLIC_KEY,
                    privateKey: process.env.VAPID_PRIVATE_KEY,
                  },
                },
              );
            } catch (e) {
              if ([404, 410].includes((e as { statusCode: number }).statusCode))
                await this.db.pushDevice.deleteMany({
                  where: { userId, endpoint: device.endpoint },
                });
              else retry = true;
            }
          }
          if (!retry)
            await this.db.notification.updateMany({
              where: { id: alert.id },
              data: { pushState: 'sent' },
            });
        }
      }
      if (users.length < batchSize) break;
    }
  }
}
