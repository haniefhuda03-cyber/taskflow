import { UseInterceptors } from '@nestjs/common';
import { WorkspaceInterceptor } from './scope.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuthenticatedGuard } from '../common/authenticated.guard.js';
import { parseWithZod } from '../common/validation.js';
import { DomainService } from './domain.service.js';

const uuid = z.string().uuid();
const createTaskSchema = z.object({
  title: z.string().min(1).max(200),
  descriptionMd: z.string().max(100000).optional(),
  status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  storyPoints: z.number().int().min(1).max(21).default(1),
  dueDate: z.string().datetime().optional(),
  sprintId: uuid.nullable().optional(),
  assigneeId: uuid.nullable().optional(),
  labelIds: z.array(uuid).optional(),
}).strict();

const updateTaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  descriptionMd: z.string().max(100000).nullable().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  storyPoints: z.number().int().min(1).max(21).optional(),
  dueDate: z.string().datetime().nullable().optional(),
  assigneeId: uuid.nullable().optional(),
}).strict();

const statusSchema = z.object({
  status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE']),
  sprintId: uuid.optional(),
  beforeTaskId: uuid.optional(),
  afterTaskId: uuid.optional(),
  position: z.number().int().min(0).optional(),
}).strict();

interface AuthRequest extends Request {
  user: { id: string; role: 'OWNER' | 'MEMBER' | 'VIEWER'; name?: string };
}

@Controller(['api/v1', 'api/v1/workspaces/:workspaceId'])
@UseInterceptors(WorkspaceInterceptor)
@UseGuards(AuthenticatedGuard)
export class DomainController {
  constructor(private readonly service: DomainService) {}

  private requestId(request: AuthRequest): string {
    const supplied = request.headers['x-request-id'];
    return typeof supplied === 'string'
      ? supplied
      : `req_${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;
  }

  @Get('users/me')
  me(@Req() request: AuthRequest) {
    return this.service.me(request.user, this.requestId(request));
  }

  @Get('users')
  users(@Req() request: AuthRequest) {
    return this.service.users(request.user, this.requestId(request));
  }

  @Get('sprints')
  sprints(@Req() request: AuthRequest) {
    return this.service.sprints(request.user, this.requestId(request));
  }

  @Post('sprints')
  createSprint(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createSprint(request.user, body, this.requestId(request));
  }

  @Patch('sprints/:id')
  updateSprint(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.updateSprint(request.user, id, body, this.requestId(request));
  }

  @Post('sprints/:id/activate')
  activateSprint(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.activateSprint(request.user, id, this.requestId(request));
  }

  @Post('sprints/:id/complete')
  completeSprint(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.completeSprint(request.user, id, body, this.requestId(request));
  }

  @Get('labels')
  labels(@Req() request: AuthRequest) {
    return this.service.labels(this.requestId(request));
  }

  @Post('labels')
  createLabel(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createLabel(request.user, body, this.requestId(request));
  }

  @Patch('labels/:id')
  updateLabel(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.updateLabel(request.user, id, body, this.requestId(request));
  }

  @Delete('labels/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteLabel(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.deleteLabel(request.user, id, this.requestId(request));
  }

  @Get('tasks')
  tasks(@Req() request: AuthRequest, @Query() query: Record<string, string | undefined>) {
    return this.service.tasks(request.user, query, this.requestId(request));
  }

  @Get('tasks/:id')
  taskDetail(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.taskDetail(request.user, id, this.requestId(request));
  }

  @Post('tasks')
  createTask(@Req() request: AuthRequest, @Body() body: unknown) {
    const dto = parseWithZod(createTaskSchema, body);
    return this.service.createTask(request.user, dto, this.requestId(request));
  }

  @Patch('tasks/:id')
  updateTask(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    const dto = parseWithZod(updateTaskSchema, body);
    return this.service.updateTask(request.user, id, dto, this.requestId(request));
  }

  @Patch('tasks/:id/status')
  updateTaskStatus(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    const dto = parseWithZod(statusSchema, body);
    return this.service.updateTaskStatus(request.user, id, dto, this.requestId(request));
  }

  @Delete('tasks/:id')
  deleteTask(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Query('permanent') permanent?: string,
    @Res({ passthrough: true }) response?: Response,
  ) {
    if (permanent === 'true') {
      response?.status(HttpStatus.NO_CONTENT);
    }
    return this.service.deleteTask(request.user, id, permanent === 'true', this.requestId(request));
  }

  @Post('tasks/:id/restore')
  @HttpCode(HttpStatus.OK)
  restoreTask(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.restoreTask(request.user, id, this.requestId(request));
  }

  @Post('tasks/:taskId/labels/:labelId')
  @HttpCode(HttpStatus.OK)
  attachLabel(
    @Req() request: AuthRequest,
    @Param('taskId') taskId: string,
    @Param('labelId') labelId: string,
  ) {
    return this.service.attachLabel(request.user, taskId, labelId, this.requestId(request));
  }

  @Delete('tasks/:taskId/labels/:labelId')
  detachLabel(
    @Req() request: AuthRequest,
    @Param('taskId') taskId: string,
    @Param('labelId') labelId: string,
  ) {
    return this.service.detachLabel(request.user, taskId, labelId, this.requestId(request));
  }

  @Post('tasks/:taskId/subtasks')
  createSubtask(
    @Req() request: AuthRequest,
    @Param('taskId') taskId: string,
    @Body() body: unknown,
  ) {
    return this.service.createSubtask(request.user, taskId, body, this.requestId(request));
  }

  @Patch('tasks/:taskId/subtasks/:subId')
  updateSubtask(
    @Req() request: AuthRequest,
    @Param('taskId') taskId: string,
    @Param('subId') subId: string,
    @Body() body: unknown,
  ) {
    return this.service.updateSubtask(request.user, taskId, subId, body, this.requestId(request));
  }

  @Delete('tasks/:taskId/subtasks/:subId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteSubtask(
    @Req() request: AuthRequest,
    @Param('taskId') taskId: string,
    @Param('subId') subId: string,
  ) {
    return this.service.deleteSubtask(request.user, taskId, subId, this.requestId(request));
  }

  @Get('tasks/:id/activities')
  taskActivities(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.service.taskActivities(id, query, this.requestId(request));
  }

  @Get('activities')
  activities(
    @Req() request: AuthRequest,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.service.activities(query, this.requestId(request));
  }

  @Post('demo/reset')
  @HttpCode(HttpStatus.OK)
  demoReset(@Req() request: AuthRequest) {
    return this.service.demoReset(request.user, this.requestId(request));
  }
}
