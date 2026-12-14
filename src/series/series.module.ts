import { Module } from '@nestjs/common';

import { SeriesController } from './series.controller';
import { SeriesService } from './series.service';

import { PrismaModule } from '../prisma/prisma.module';
import { PostsModule } from '../posts/posts.module';

@Module({
  imports: [
    PrismaModule,
    PostsModule,
  ],
  controllers: [SeriesController],
  providers: [SeriesService],
  exports: [SeriesService],
})
export class SeriesModule { }