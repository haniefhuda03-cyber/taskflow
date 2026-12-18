import assert from 'node:assert/strict';
import test from 'node:test';
import { subject } from '@casl/ability';
import { filter } from '@ucast/mongo2js';
import { AbilityFactory, rulesToTaskCondition } from './ability.factory.js';

const factory = new AbilityFactory();

test('owner can manage resources except completed sprints and their descendants', () => {
  const ability = factory.create({ id: 'owner-id', role: 'OWNER' }, true);

  assert.equal(ability.can('update', subject('Sprint', { status: 'ACTIVE' })), true);
  assert.equal(ability.can('update', subject('Sprint', { status: 'COMPLETED' })), false);
  assert.equal(ability.can('delete', subject('Task', { sprintStatus: 'COMPLETED' })), false);
  assert.equal(ability.can('reset', 'DemoReset'), true);
});

test('member task mutations are limited to owned or assigned tasks', () => {
  const ability = factory.create({ id: 'member-id', role: 'MEMBER' }, false);

  assert.equal(ability.can('create', 'Task'), true);
  assert.equal(ability.can('update', subject('Task', { ownerId: 'member-id' })), true);
  assert.equal(ability.can('update', subject('Task', { assigneeId: 'member-id' })), true);
  assert.equal(ability.can('update', subject('Task', { ownerId: 'other-id' })), false);
  assert.equal(ability.can('delete', subject('Task', { ownerId: 'other-id' })), false);
  assert.equal(ability.can('hardDelete', 'Task'), false);
});

test('member database conditions preserve ownership and completed-sprint restrictions', () => {
  const ability = factory.create({ id: 'member-id', role: 'MEMBER' }, false);
  const condition = rulesToTaskCondition(ability, 'update', 'Task');

  assert.ok(condition);
  const matches = filter(condition);
  assert.equal(matches({ ownerId: 'member-id', sprintStatus: 'ACTIVE' }), true);
  assert.equal(matches({ assigneeId: 'member-id', sprintStatus: 'ACTIVE' }), true);
  assert.equal(matches({ ownerId: 'other-id', sprintStatus: 'ACTIVE' }), false);
  assert.equal(matches({ ownerId: 'member-id', sprintStatus: 'COMPLETED' }), false);
});

test('viewer is read-only and can only read their own user record', () => {
  const ability = factory.create({ id: 'viewer-id', role: 'VIEWER' }, false);

  assert.equal(ability.can('read', 'Task'), true);
  assert.equal(ability.can('create', 'Task'), false);
  assert.equal(ability.can('read', subject('User', { id: 'viewer-id' })), true);
  assert.equal(ability.can('read', subject('User', { id: 'other-id' })), false);
});
