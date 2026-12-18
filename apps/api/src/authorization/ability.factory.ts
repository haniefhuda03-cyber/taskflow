import { Injectable } from '@nestjs/common';
import {
  Ability,
  AbilityBuilder,
  createMongoAbility,
  type MongoQuery,
  type MongoAbility,
  type SubjectType,
  type ForcedSubject,
} from '@casl/ability';
import { rulesToCondition } from '@casl/ability/extra';

export type UserRole = 'OWNER' | 'MEMBER' | 'VIEWER';
export type Action =
  | 'manage'
  | 'read'
  | 'readDeleted'
  | 'create'
  | 'update'
  | 'delete'
  | 'hardDelete'
  | 'restore'
  | 'reorder'
  | 'assign'
  | 'unassign'
  | 'reset';
interface SprintSubject extends ForcedSubject<'Sprint'> {
  status?: string;
}

interface TaskSubject extends ForcedSubject<'Task'> {
  ownerId?: string;
  assigneeId?: string;
  sprintStatus?: string;
}

interface TaskLabelSubject extends ForcedSubject<'TaskLabel'> {
  taskOwnerId?: string;
  taskAssigneeId?: string;
  sprintStatus?: string;
}

interface SubtaskSubject extends ForcedSubject<'Subtask'> {
  taskOwnerId?: string;
  taskAssigneeId?: string;
  sprintStatus?: string;
}

interface UserSubject extends ForcedSubject<'User'> {
  id?: string;
}

export type Subject =
  | 'Sprint'
  | 'Task'
  | 'TaskLabel'
  | 'Subtask'
  | 'Label'
  | 'Activity'
  | 'User'
  | 'DemoReset'
  | SprintSubject
  | TaskSubject
  | TaskLabelSubject
  | SubtaskSubject
  | UserSubject;
export type AppAbility = Ability<[Action, Subject], MongoQuery>;

export interface AbilityUser {
  id: string;
  role: UserRole;
}

@Injectable()
export class AbilityFactory {
  create(user: AbilityUser, demoMode: boolean): AppAbility {
    const { can, cannot, rules } = new AbilityBuilder<AppAbility>(createMongoAbility);

    can('read', ['Sprint', 'Task', 'TaskLabel', 'Subtask', 'Label', 'Activity']);

    if (user.role === 'OWNER') {
      can('manage', ['Sprint', 'Task', 'TaskLabel', 'Subtask', 'Label']);
      can('readDeleted', 'Task');
      can('hardDelete', 'Task');
      can('restore', 'Task');
      can('read', 'User');
      if (demoMode) {
        can('reset', 'DemoReset');
      }
    } else if (user.role === 'MEMBER') {
      can('read', 'User');
      can('create', 'Task');
      can(['update', 'reorder', 'assign', 'unassign'], 'Task', { ownerId: user.id });
      can(['update', 'reorder', 'assign', 'unassign'], 'Task', { assigneeId: user.id });
      can('delete', 'Task', { ownerId: user.id });
      can(['create', 'update', 'delete'], 'Subtask', { taskOwnerId: user.id });
      can(['create', 'update', 'delete'], 'Subtask', { taskAssigneeId: user.id });
      can(['assign', 'unassign'], 'TaskLabel', { taskOwnerId: user.id });
      can(['assign', 'unassign'], 'TaskLabel', { taskAssigneeId: user.id });
    } else {
      can('read', 'User', { id: user.id });
    }

    cannot('manage', 'Sprint', { status: 'COMPLETED' });
    cannot('manage', 'Task', { sprintStatus: 'COMPLETED' });
    cannot('manage', 'TaskLabel', { sprintStatus: 'COMPLETED' });
    cannot('manage', 'Subtask', { sprintStatus: 'COMPLETED' });

    return createMongoAbility<AppAbility>(rules);
  }
}

export function rulesToTaskCondition(
  ability: AppAbility,
  action: Action,
  subject: Extract<Subject, SubjectType>,
): MongoQuery | null {
  return rulesToCondition(
    ability.rulesFor(action, subject),
    (rule) => {
      const conditions = rule.conditions ?? {};
      return rule.inverted ? { $nor: [conditions] } : conditions;
    },
    {
      and: (conditions) => ({ $and: conditions }),
      or: (conditions) => ({ $or: conditions }),
      empty: () => ({}),
    },
  );
}

export type AbilityImportCompatibility = MongoAbility<[Action, Subject]>;
