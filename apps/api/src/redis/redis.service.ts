import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { createClient } from 'redis';
import { env } from '../config/env.js';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client = createClient({
    url: env.redisUrl,
    RESP: 2,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 1000,
      reconnectStrategy: (attempt) => {
        if (attempt > 20) {
          return 30000;
        }
        return Math.min(250 * 2 ** Math.min(attempt - 1, 7), 30000);
      },
    },
  });

  constructor() {
    this.client.on('error', (error: Error) => {
      this.logger.error(error.message, error.stack);
    });
  }

  getClient() {
    return this.client;
  }

  async ping(): Promise<string> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        (async () => {
          if (!this.client.isOpen) {
            await this.client.connect();
          }
          return this.client.ping();
        })(),
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('Redis ping timed out.')), 1500);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.isOpen) {
      await this.client.close();
    }
  }
}
