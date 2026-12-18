import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { createClient } from 'redis';
import { env } from '../config/env.js';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client = createClient({
    url: env.redisUrl,
    socket: {
      connectTimeout: 1000,
      reconnectStrategy: (attempt) =>
        attempt < 2 ? Math.min(attempt * 250, 500) : new Error('Redis reconnect limit reached.'),
    },
  });

  constructor() {
    this.client.on('error', (error: Error) => {
      this.logger.error(error.message, error.stack);
    });
  }

  async ping(): Promise<string> {
    if (!this.client.isOpen) {
      await this.client.connect();
    }
    return this.client.ping();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.isOpen) {
      await this.client.close();
    }
  }
}
