
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';

import { Observable } from 'rxjs';

import { Request, Response } from 'express';

import { ApiLogsService } from '../../api-logs.service';

@Injectable()
export class ApiLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ApiLoggingInterceptor.name);

  constructor(
    private readonly apiLogsService: ApiLogsService,
  ) {}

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

      const logData = {
        userId,
        method,
        endpoint,
        statusCode,
        executionTime,
      };

      // Existing terminal API logging
      this.logger.log(
        JSON.stringify({
          time: currentTime,
          ...logData,
        }),
      );

      try {
        // Existing database logging method - KEEP
        await this.apiLogsService.createLog(logData);

        this.logger.log(
          `API LOG SAVED: ${method} ${endpoint} (${executionTime}ms)`,
        );

      } catch (error) {
        this.logger.error(
          `Failed to save API log: ${method} ${endpoint}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    };

    // Existing API response behaviour remains unchanged.
    const logOnResponseFinish = () => {
      void saveLog(response.statusCode);
    };

    const logOnResponseClose = () => {
      if (!logSaved) {
        void saveLog(
          response.writableFinished ? response.statusCode : 499,
        );
      }
    };

    response.once('finish', logOnResponseFinish);
    response.once('close', logOnResponseClose);

    return next.handle();
  }
}
