import {
  Catch,
  HttpException,
  HttpStatus,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import type { Request, Response } from 'express';
import { TaskFlowException } from './taskflow.exception.js';

@Catch()
export class TaskFlowExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const requestId =
      typeof request.headers['x-request-id'] === 'string'
        ? request.headers['x-request-id']
        : 'unknown';
    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'Internal server error';
    let details: unknown[] = [];

    if (exception instanceof TaskFlowException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse() as {
        code: string;
        message: string;
        details: unknown[];
        statusCode: number;
      };
      code = body.code;
      message = body.message;
      details = body.details;
    } else if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      code =
        statusCode === HttpStatus.UNAUTHORIZED
          ? 'AUTH_UNAUTHORIZED'
          : statusCode === HttpStatus.FORBIDDEN
            ? 'FORBIDDEN_RESOURCE'
            : statusCode === HttpStatus.NOT_FOUND
              ? 'TASK_NOT_FOUND'
              : 'VALIDATION_ERROR';
      message = exception.message;
    }

    response.status(statusCode).json({
      error: {
        code,
        message,
        details,
        statusCode,
        requestId,
        timestamp: new Date().toISOString(),
        path: request.originalUrl,
      },
    });
  }
}
