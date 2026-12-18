import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

export type ComponentStatus = 'up' | 'down';

export interface ReadinessResult {
  status: 'ok' | 'error';
  components: {
    postgres: ComponentStatus;
    redis: ComponentStatus;
  };
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async readiness(): Promise<ReadinessResult> {
    const [postgres, redis] = await Promise.all([
      this.probe('PostgreSQL', async () => {
        await this.prisma.$queryRaw`SELECT 1`;
      }),
      this.probe('Redis', async () => {
        await this.redis.ping();
      }),
    ]);

    return {
      status: postgres === 'up' && redis === 'up' ? 'ok' : 'error',
      components: { postgres, redis },
    };
  }

  private async probe(name: string, operation: () => Promise<void>): Promise<ComponentStatus> {
    try {
      await operation();
      return 'up';
    } catch (error) {
      const details = error instanceof Error ? error.stack : String(error);
      this.logger.error(`Readiness probe failed for ${name}.`, details);
      return 'down';
    }
  }
}
