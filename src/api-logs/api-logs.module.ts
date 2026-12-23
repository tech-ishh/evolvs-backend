
import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';

import { PrismaModule } from '../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';

import { ApiLogsService } from './api-logs.service';
import { ApiLogsProcessor } from './api-logs.processor';
import { ApiLogsGateway } from './api-logs.gateway';

import { ApiLoggingInterceptor } from './interceptors/api-logging/api-logging.interceptor';
import { ExcelExportService } from './excel-export/excel-export.service';
import { ApiLogsSchedulerService } from './api-logs-scheduler/api-logs-scheduler.service';
import { ApiLogsController } from './api-logs.controller';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,

    BullModule.registerQueue({
      name: 'api-logs',
    }),
  ],

  controllers: [
    ApiLogsController,
  ],

  providers: [
    ApiLogsService,
    ApiLogsProcessor,
    ApiLogsGateway,

    {
      provide: APP_INTERCEPTOR,
      useClass: ApiLoggingInterceptor,
    },

    ExcelExportService,
    ApiLogsSchedulerService,
  ],

  exports: [
    ApiLogsService,
    ApiLogsGateway,
  ],
})
export class ApiLogsModule { }
