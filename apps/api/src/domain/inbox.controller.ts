import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import sharp from 'sharp';
import { z } from 'zod';
import { AuthenticatedGuard } from '../common/authenticated.guard.js';
import { parseWithZod as parse } from '../common/validation.js';
import { TaskFlowException } from '../common/taskflow.exception.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { deny, missing, requireMember, type SessionRequest } from './scope.js';
import { digest } from './workspaces.controller.js';
import { canSendTo, reportRecipient } from './mail.js';

const settings = z
  .strictObject({
    enabled: z.boolean(),
    quiet: z.boolean(),
    push: z.boolean(),
    personal: z.boolean(),
    team: z.boolean(),
    sprint: z.boolean(),
    logbook: z.boolean(),
    access: z.boolean(),
  })
  .partial();
const endpoint = z
  .url()
  .max(2048)
  .refine((v) => {
    const u = new URL(v);
    return (
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)$/.test(
        u.hostname,
      )
    );
  });
const image = z
  .string()
  .max(7000000)
  .regex(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/);
async function clean(input: string, avatar: boolean) {
  try {
    const bytes = Buffer.from(input.split(',')[1], 'base64');
    if (bytes.length > 5 * 1024 * 1024) throw Error();
    const img = sharp(bytes, { limitInputPixels: 25000000 });
    const metadata = await img.metadata();
    if (
      !['jpeg', 'png', 'webp'].includes(metadata.format) ||
      Number(metadata.pages) > 1
    )
      throw Error();
    return await img
      .rotate()
      .resize(avatar ? 320 : 1600, avatar ? 320 : 1600, {
        fit: avatar ? 'cover' : 'inside',
        withoutEnlargement: !avatar,
      })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    throw new TaskFlowException(
      'VALIDATION_ERROR',
      'Upload a valid JPEG, PNG or WebP up to 5 MB and 25 megapixels.',
      400,
    );
  }
}
const Bucket = process.env.S3_BUCKET;
// Deployments using database-backed avatars need no platform AWS SDK.
async function createStorage() {
  const { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand } =
    await import('@aws-sdk/client-s3');
  return {
    GetObjectCommand, PutObjectCommand, DeleteObjectCommand,
    client: new S3Client({
      region: process.env.AWS_REGION || 'auto',
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: true,
    }),
  };
}
const storage = Bucket ? await createStorage() : null;
const photos = ['me/photo', 'workspaces/:workspaceId/photo'];
@Controller('api/v1')
@UseGuards(AuthenticatedGuard)
export class InboxController {
  constructor(private readonly db: PrismaService) {}
  @Get('me/notifications')
  async inbox(@Req() req: SessionRequest) {
    const userId = req.user.id;
    const [entries, preferences] = await Promise.all([
      this.db.notification.findMany({
        where: {
          userId,
          dismissed: false,
          OR: [
            { workspaceId: null },
            {
              workspace: { memberships: { some: { userId, suspended: false } } },
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.db.preference.findMany({ where: { userId } }),
    ]);
    return { data: { entries, preferences } };
  }
  @Patch('me/notifications/:id')
  async read(@Req() req: SessionRequest, @Param('id') raw: string) {
    const id = raw === 'all' ? undefined : parse(z.uuid(), raw);
    return {
      data: await this.db.notification.updateMany({
        where: { userId: req.user.id, id },
        data: { read: true },
      }),
    };
  }
  @Delete('me/notifications/:id')
  async remove(@Req() req: SessionRequest, @Param('id') raw: string) {
    const id = parse(z.uuid(), raw);
    if (
      !(
        await this.db.notification.updateMany({
          where: { userId: req.user.id, id, dismissed: false },
          data: { dismissed: true, title: '', pushState: 'off' },
        })
      ).count
    )
      missing();
    return { data: { id } };
  }
  @Patch('me/preferences')
  async prefs(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(
      z.strictObject({
        scope: z.union([z.uuid(), z.literal('all')]),
        settings,
      }),
      body,
    );
    const userId = req.user.id;
    return this.db.$transaction(async (tx) => {
      if (data.scope !== 'all') await requireMember(tx, userId, data.scope);
      return {
        data: await tx.preference.upsert({
          where: { userId_scope: { userId, scope: data.scope } },
          create: { ...data, userId },
          update: { settings: data.settings },
        }),
      };
    });
  }
  @Post('me/push-subscriptions')
  async subscribe(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(
      z.object({
        endpoint,
        keys: z.strictObject({
          p256dh: z.base64url().min(86).max(88),
          auth: z.base64url().min(22).max(24),
        }),
      }),
      body,
    );
    const userId = req.user.id;
    await this.db.pushDevice.upsert({
      where: { endpoint: data.endpoint },
      create: { ...data, userId },
      update: { keys: data.keys, userId },
    });
    return { data: { subscribed: true } };
  }
  @Delete('me/push-subscriptions')
  async unsubscribe(@Req() req: SessionRequest, @Body() body: unknown) {
    const data = parse(z.strictObject({ endpoint }), body);
    return {
      data: await this.db.pushDevice.deleteMany({
        where: { ...data, userId: req.user.id },
      }),
    };
  }
  @Get('support/bugs/:id')
  async receipt(@Req() req: SessionRequest, @Param('id') raw: string) {
    const id = parse(z.uuid(), raw);
    const report = await this.db.bugReport.findFirst({
      where: { id, userId: req.user.id },
      select: { id: true, state: true, attempts: true },
    });
    if (!report) missing();
    return { data: { id, state: report.state, retrying: report.state === 'pending' && report.attempts > 0, mailEnabled: canSendTo(reportRecipient) } };
  }
  @Post('support/bugs')
  async report(@Req() req: SessionRequest, @Body() body: unknown) {
    const field = z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .transform((v) =>
        v.replace(
          /(?:bearer\s+|(?:password|token|cookie|authorization)\s*[:=]\s*)\S+/gi,
          '[redacted]',
        ),
      );
    const { screenshot, ...details } = parse(
      z.strictObject({
        title: field,
        description: field,
        steps: field,
        expected: field,
        category: z.enum(['Interface', 'Account', 'Workspace', 'Other']),
        severity: z.enum(['Low', 'Normal', 'High', 'Critical']),
        screenshot: image.optional(),
      }),
      body,
    );
    const userId = req.user.id;
    const key = digest(
      userId + JSON.stringify(details) + new Date().toISOString().slice(0, 10),
    );
    if (
      (await this.db.bugReport.count({
        where: { userId, createdAt: { gt: new Date(Date.now() - 3600000) } },
      })) >= 5
    )
      throw new TaskFlowException(
        'RATE_LIMIT_EXCEEDED',
        'Report limit reached. Try again in an hour.',
        429,
      );
    // Capture the account at submission so retries never use a later address.
    const reporter = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { name: true, email: true, emailVerified: true },
    });
    const data = await this.db.bugReport.upsert({
      where: { digest: key },
      create: {
        userId,
        digest: key,
        details: {
          ...details,
          reporter,
          ...(screenshot && { screenshot: (await clean(screenshot, false)).toString('base64') }),
        },
      },
      update: {},
      select: { id: true, state: true },
    });
    return { data: { ...data, mailEnabled: canSendTo(reportRecipient) } };
  }
  @Get(photos)
  async photo(@Req() req: SessionRequest, @Res() res: Response) {
    const workspaceId = parse(z.uuid().optional(), req.params.workspaceId);
    const userId = req.user.id;
    const record = workspaceId
      ? await this.db.workspace.findFirst({
          where: {
            id: workspaceId,
            memberships: { some: { userId, suspended: false } },
          },
        })
      : await this.db.user.findUnique({ where: { id: userId } });
    const key = record?.image?.split('?asset=')[1];
    if (!storage || !key || !z.uuid().safeParse(key).success) missing();
    const object = await storage.client.send(
      new storage.GetObjectCommand({
        Bucket,
        Key: (workspaceId ?? userId) + '/' + key,
      }),
    );
    res
      .set('Cache-Control', 'private, no-store')
      .type('image/webp')
      .send(Buffer.from(await object.Body!.transformToByteArray()));
  }
  @Post(photos)
  async setPhoto(@Req() req: SessionRequest, @Body() body: unknown) {
    const workspaceId = parse(z.uuid().optional(), req.params.workspaceId);
    const userId = req.user.id;
    const input = parse(z.strictObject({ image: image.nullable() }), body);
    if (
      workspaceId &&
      !(await this.db.membership.count({
        where: { workspaceId, userId, role: 'OWNER' },
      }))
    )
      deny();
    const bytes = input.image ? await clean(input.image, true) : null;
    const key = crypto.randomUUID();
    if (bytes && storage)
      await storage.client.send(
        new storage.PutObjectCommand({
          Bucket,
          Key: (workspaceId ?? userId) + '/' + key,
          Body: bytes,
          ContentType: 'image/webp',
        }),
      );
    const uri = bytes
      ? storage
        ? '/api/v1/' +
          (workspaceId ? 'workspaces/' + workspaceId : 'me') +
          '/photo?asset=' +
          key
        : 'data:image/webp;base64,' + bytes.toString('base64')
      : null;
    const old = await this.db.$transaction(async (tx) => {
      if (workspaceId) await requireMember(tx, userId, workspaceId, true);
      const previous = workspaceId
        ? await tx.workspace.findUniqueOrThrow({ where: { id: workspaceId } })
        : await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (workspaceId)
        await tx.workspace.update({
          where: { id: workspaceId },
          data: { image: uri },
        });
      else
        await tx.user.update({ where: { id: userId }, data: { image: uri } });
      return previous.image;
    });
    const prior = old?.split('?asset=')[1];
    if (storage && prior && z.uuid().safeParse(prior).success)
      await storage.client.send(
        new storage.DeleteObjectCommand({
          Bucket,
          Key: (workspaceId ?? userId) + '/' + prior,
        }),
      );
    return { data: { image: uri } };
  }
}
