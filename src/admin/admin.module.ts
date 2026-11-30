
import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { ApiLogsModule } from '../api-logs/api-logs.module';

@Module({
  imports: [PrismaModule,ApiLogsModule],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
