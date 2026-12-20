import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import express from 'express';
import type { Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';
import { configureHttpApp } from './http/configure-http.js';

export async function createHttpApp() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    abortOnError: false,
  });
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.use(express.json({ limit: '1mb' }));
  expressApp.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.useLogger(app.get(Logger));
  configureHttpApp(app);

  const openApiConfig = new DocumentBuilder()
    .setTitle('TaskFlow API Studio')
    .setDescription('RESTful To-Do and Agile/Scrum Board API')
    .setVersion('1.3.0')
    .setOpenAPIVersion('3.1.0')
    .addServer(process.env.TASKFLOW_RUNTIME === 'netlify' ? env.betterAuthUrl : 'http://localhost:4000')
    .build();
  const openApiDocument = SwaggerModule.createDocument(app, openApiConfig);
  openApiDocument.paths['/api/v1/auth/sign-up/email'] = {
    post: {
      summary: 'Sign up with email and password',
      description: 'Native Better Auth envelope. Role is server-controlled and input is false.',
      responses: { '201': { description: 'Account created' } },
    },
  };
  openApiDocument.paths['/api/v1/auth/sign-in/email'] = {
    post: {
      summary: 'Sign in with email and password',
      description: 'Native Better Auth envelope.',
      responses: { '200': { description: 'Session created' } },
    },
  };
  openApiDocument.paths['/api/v1/auth/sign-out'] = {
    post: { summary: 'Sign out', responses: { '200': { description: 'Session revoked' } } },
  };
  openApiDocument.paths['/api/v1/auth/get-session'] = {
    get: { summary: 'Get active session', responses: { '200': { description: 'Active session' } } },
  };
  expressApp.get('/api/v1/docs-json', (_request: Request, response: Response) => {
    response.json(openApiDocument);
  });
  expressApp.use(
    '/api/v1/docs',
    apiReference({
      withFastify: false,
      spec: { url: '/api/v1/docs-json' },
      pageTitle: 'TaskFlow API Studio Documentation',
    }),
  );
  return app;
}
