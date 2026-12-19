import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../app.module.js';

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: false,
    bodyParser: false,
  });
  await app.init();
  const config = new DocumentBuilder()
    .setTitle('TaskFlow API Studio')
    .setDescription(
      'Private tasks, logbooks, reminders and workspace-scoped Scrum. Unscoped board routes require a single active membership.',
    )
    .setVersion('2.0.0')
    .setOpenAPIVersion('3.1.0')
    .addServer('http://localhost:4000')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  const actions: Record<string, string> = {
    PersonalController_choices: 'Find tasks available for this logbook',
    PersonalController_tasks: 'List your private tasks',
    PersonalController_create: 'Create a private task',
    PersonalController_edit: 'Edit, complete or restore a private task',
    PersonalController_remove: 'Move a task to trash or delete permanently',
    PersonalController_list: 'Read daily entries available to you',
    PersonalController_save: 'Save a draft or submit your daily logbook',
    PersonalController_deleteEntry: 'Delete your logbook entry',
    WorkspacesController_me: 'Read your profile, memberships and server clock',
    WorkspacesController_profile: 'Update your name and time zone',
    WorkspacesController_close:
      'Close your account after password confirmation',
    WorkspacesController_list: 'List your active workspaces',
    WorkspacesController_create: 'Create a workspace as owner',
    WorkspacesController_update: 'Edit workspace identity',
    WorkspacesController_remove: 'Delete an owned workspace',
    WorkspacesController_code: 'Enable, disable or rotate a shared join code',
    WorkspacesController_join: 'Redeem an invitation or join code',
    WorkspacesController_members: 'List workspace members',
    WorkspacesController_change: 'Manage access and roles',
    WorkspacesController_leave: 'Leave or remove a member',
    WorkspacesController_invites: 'List pending invitations',
    WorkspacesController_invite:
      'Invite by email or initiate ownership transfer',
    WorkspacesController_revoke: 'Revoke an invitation',
    WorkspacesController_archive:
      'Archive a sprint and move open work to backlog',
    InboxController_inbox: 'Read your inbox and preferences',
    InboxController_read: 'Mark a notification or all as read',
    InboxController_remove: 'Dismiss a notification',
    InboxController_prefs: 'Set notification preferences',
    InboxController_subscribe: 'Enable push on this device',
    InboxController_unsubscribe: 'Remove a push subscription',
    InboxController_report: 'Submit a bug report',
    InboxController_receipt: 'Check the delivery status of your own bug report',
    InboxController_photo: 'Read an authorized avatar',
    InboxController_setPhoto: 'Change or remove an avatar',
  };
  for (const [path, methods] of Object.entries(document.paths)) {
    for (const method of ['get', 'post', 'patch', 'delete'] as const) {
      const operation = methods?.[method];
      if (!operation) continue;
      const id = operation.operationId?.replace(/(?:_\d+|\[\d+\])$/, '') ?? method;
      operation.operationId =
        method + '_' + path.replace(/[^a-zA-Z0-9]+/g, '_') + '_' + id;
      operation.summary ??=
        actions[id] ??
        id
          .split('_')
          .pop()!
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .toLowerCase();
      operation.parameters = Array.from(
        path.matchAll(/\{(\w+)\}/g),
        ([, name]) => ({
          name,
          in: 'path',
          required: true,
          schema: { type: 'string' },
        }),
      );
    }
  }
  document.paths['/api/v1/auth/sign-up/email'] = {
    post: {
      summary: 'Sign up with email and password',
      description:
        'Native Better Auth envelope. Role is server-controlled and input is false.',
      responses: { '201': { description: 'Account created' } },
    },
  };
  document.paths['/api/v1/auth/sign-in/email'] = {
    post: {
      summary: 'Sign in with email and password',
      responses: { '200': { description: 'Session created' } },
    },
  };
  document.paths['/api/v1/auth/sign-out'] = {
    post: {
      summary: 'Sign out',
      responses: { '200': { description: 'Session revoked' } },
    },
  };
  document.paths['/api/v1/auth/get-session'] = {
    get: {
      summary: 'Get active session',
      responses: { '200': { description: 'Active session' } },
    },
  };
  for (const [action, summary] of Object.entries({
    'send-verification-email': 'Request an email verification link',
    'change-password': 'Update your password',
    'request-password-reset': 'Request a password reset link',
    'reset-password': 'Reset a password with a one-time token',
    'change-email': 'Request an email change',
    'revoke-other-sessions': 'Sign out other devices',
  }))
    document.paths['/api/v1/auth/' + action] = {
      post: {
        summary,
        responses: { '200': { description: 'Native Better Auth response' } },
      },
    };
  for (const [path, summary] of Object.entries({
    'verify-email': 'Confirm an email address from a one-time link',
    'reset-password/{token}': 'Validate a password reset link and redirect to the app',
  })) {
    document.paths['/api/v1/auth/' + path] = {
      get: {
        summary,
        parameters: path.includes('{token}')
          ? [{ name: 'token', in: 'path', required: true, schema: { type: 'string' } }]
          : [{ name: 'token', in: 'query', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: 'Confirmation' }, '302': { description: 'Continue in TaskFlow' } },
      },
    };
  }
  const output = resolve(process.cwd(), 'openapi.json');
  await writeFile(output, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  await app.close();
  console.log(`OpenAPI exported to ${output}`);
  console.log(
    `Endpoint count: ${Object.values(document.paths).reduce((count, item) => count + (item ? Object.keys(item).filter((method) => ['get', 'post', 'patch', 'put', 'delete'].includes(method)).length : 0), 0)}`,
  );
}

void exportOpenApi();
