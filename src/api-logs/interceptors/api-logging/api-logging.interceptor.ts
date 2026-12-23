
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';

import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { Observable } from 'rxjs';

import { Request, Response } from 'express';

import { ApiLogJob } from '../../api-logs.processor';

@Injectable()
export class ApiLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ApiLoggingInterceptor.name);

  constructor(
    @InjectQueue('api-logs')
    private readonly apiLogsQueue: Queue,
  ) { }

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {

    const httpContext = context.switchToHttp();

    const request = httpContext.getRequest<Request>();
    const response = httpContext.getResponse<Response>();

    const startTime = Date.now();

    const method = request.method;
    const endpoint = request.originalUrl;

    const userId =
      (request as Request & {
        user?: { userId?: number };
      }).user?.userId ?? null;

    const currentTime = new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
    });

    let logSaved = false;

    const saveLog = async (statusCode: number) => {
      if (logSaved) return;

      logSaved = true;

      const executionTime = Date.now() - startTime;

      const logData: ApiLogJob = {
        userId,
        method,
        endpoint,
        statusCode,
        executionTime,
      };

      this.logger.log(
        JSON.stringify({
          time: currentTime,
          ...logData,
        }),
      );

      try {
        // Add API log job to BullMQ queue
        const job = await this.apiLogsQueue.add(
          'create-api-log',
          logData,
          {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 1000,
            },
            removeOnComplete: 1000,
            removeOnFail: false,
          },
        );

        this.logger.log(
          `API LOG JOB ADDED: ${job.id} | ${method} ${endpoint}`,
        );

      } catch (error) {
        this.logger.error(
          `Failed to add API log job: ${method} ${endpoint}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    };

    response.once('finish', () => {
      void saveLog(response.statusCode);
    });

    response.once('close', () => {
      if (!logSaved) {
        void saveLog(
          response.writableFinished ? response.statusCode : 499,
        );
      }
    });

    return next.handle();
  }
}
