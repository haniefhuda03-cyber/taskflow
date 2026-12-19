import { Reminders } from './reminders.js';
import { InboxController } from './inbox.controller.js';
import { PersonalController } from './personal.controller.js';
import { WorkspacesController } from './workspaces.controller.js';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { AuthenticatedGuard } from '../common/authenticated.guard.js';
import { DomainController } from './domain.controller.js';
import { DomainService } from './domain.service.js';

@Module({
  imports: [PrismaModule, RedisModule, AuthorizationModule],
  controllers: [InboxController, PersonalController, WorkspacesController, DomainController],
  providers: [Reminders, DomainService, AuthenticatedGuard],
})
export class DomainModule {}
