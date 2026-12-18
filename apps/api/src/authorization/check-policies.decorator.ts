import { SetMetadata } from '@nestjs/common';
import type { AppAbility } from './ability.factory.js';

export const CHECK_POLICIES_KEY = 'taskflow:check_policies';
export type PolicyHandler = (ability: AppAbility) => boolean;

export const CheckPolicies = (...handlers: PolicyHandler[]) =>
  SetMetadata(CHECK_POLICIES_KEY, handlers);
