import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../app.module.js';

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(AppModule, { logger: false, bodyParser: false });
  await app.init();
  const config = new DocumentBuilder()
    .setTitle('TaskFlow API Studio')
    .setDescription('RESTful To-Do and Agile/Scrum Board API')
    .setVersion('1.3.0')
    .setOpenAPIVersion('3.1.0')
    .addServer('http://localhost:4000')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  document.paths['/api/v1/auth/sign-up/email'] = {
    post: {
      summary: 'Sign up with email and password',
      description: 'Native Better Auth envelope. Role is server-controlled and input is false.',
      responses: { '201': { description: 'Account created' } },
    },
  };
  document.paths['/api/v1/auth/sign-in/email'] = {
    post: { summary: 'Sign in with email and password', responses: { '200': { description: 'Session created' } } },
  };
  document.paths['/api/v1/auth/sign-out'] = {
    post: { summary: 'Sign out', responses: { '200': { description: 'Session revoked' } } },
  };
  document.paths['/api/v1/auth/get-session'] = {
    get: { summary: 'Get active session', responses: { '200': { description: 'Active session' } } },
  };
  const output = resolve(process.cwd(), 'openapi.json');
  await writeFile(output, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  await app.close();
  console.log(`OpenAPI exported to ${output}`);
  console.log(`Endpoint count: ${Object.values(document.paths).reduce((count, item) => count + (item ? Object.keys(item).filter((method) => ['get', 'post', 'patch', 'put', 'delete'].includes(method)).length : 0), 0)}`);
}

void exportOpenApi();
