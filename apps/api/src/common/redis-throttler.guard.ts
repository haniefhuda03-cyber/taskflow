import { Inject, Injectable, Logger, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { getOptionsToken, getStorageToken } from '@nestjs/throttler';
import type {
  ThrottlerLimitDetail,
  ThrottlerModuleOptions,
  ThrottlerRequest,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { RedisService } from '../redis/redis.service.js';

@Injectable()
export class RedisThrottlerGuard extends ThrottlerGuard {
  private readonly failOpenLogger = new Logger(RedisThrottlerGuard.name);

  constructor(
    @Inject(getOptionsToken()) options: ThrottlerModuleOptions,
    @Inject(getStorageToken()) storageService: ThrottlerStorage,
    reflector: Reflector,
    private readonly redis: RedisService,
  ) {
    super(options, storageService, reflector);
  }

  protected override async handleRequest(
    requestProps: ThrottlerRequest,
  ): Promise<boolean> {
    try {
      await this.redis.ping();
    } catch (error) {
      this.failOpenLogger.warn(
        `Redis is unreachable; the business throttler is fail-open. ${
          error instanceof Error ? error.message : 'Redis ping failed.'
        }`,
      );
      return true;
    }
    return super.handleRequest(requestProps);
  }

  protected override async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const { res } = this.getRequestResponse(context);
    const retryAfter = Math.ceil(throttlerLimitDetail.timeToExpire / 1000);
    res.setHeader?.('Retry-After', String(retryAfter));
    res.setHeader?.('X-RateLimit-Limit-business', String(throttlerLimitDetail.limit));
    res.setHeader?.(
      'X-RateLimit-Remaining-business',
      String(Math.max(0, throttlerLimitDetail.limit - throttlerLimitDetail.totalHits)),
    );
    res.setHeader?.('X-RateLimit-Reset-business', String(retryAfter));
    await super.throwThrottlingException(context, throttlerLimitDetail);
  }
}
