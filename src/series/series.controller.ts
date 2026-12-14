
import {
    Controller,
    Post,
    Get,
    Patch,
    Delete,
    Body,
    Req,
    UseGuards,
    UnauthorizedException,
    Param,
    ParseIntPipe,
} from '@nestjs/common';

import { SeriesService } from './series.service';
import { CreateSeriesDto } from './dto/create-series.dto';
import { UpdateSeriesDto } from './dto/update-series.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Controller('series')
export class SeriesController {
    constructor(
        private readonly seriesService: SeriesService,
    ) { }

    // =====================================
    // CREATE SERIES
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Post()
    async createSeries(
        @Body() dto: CreateSeriesDto,
        @Req() req: any,
    ) {
        const userId = Number(req.user?.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new UnauthorizedException(
                'Invalid authenticated user',
            );
        }

        return this.seriesService.createSeries(
            userId,
            dto,
        );
    }


    // =====================================
    // UPDATE POST INSIDE SERIES
    // =====================================

    @Patch(':seriesId/posts/:postId')
    @UseGuards(JwtAuthGuard)
    async updateSeriesPost(
        @Param('seriesId', ParseIntPipe) seriesId: number,
        @Param('postId', ParseIntPipe) postId: number,
        @Body() dto: { caption?: string },
        @Req() req: any,
    ) {
        const userId = Number(req.user?.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new UnauthorizedException(
                'Invalid authenticated user',
            );
        }

        return this.seriesService.updateSeriesPost(
            userId,
            seriesId,
            postId,
            dto,
        );
    }


    // =====================================
    // DELETE POST INSIDE SERIES
    // =====================================

    @Delete(':seriesId/posts/:postId')
    @UseGuards(JwtAuthGuard)
    async deleteSeriesPost(
        @Param('seriesId', ParseIntPipe) seriesId: number,
        @Param('postId', ParseIntPipe) postId: number,
        @Req() req: any,
    ) {
        const userId = Number(req.user?.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new UnauthorizedException(
                'Invalid authenticated user',
            );
        }

        return this.seriesService.deleteSeriesPost(
            userId,
            seriesId,
            postId,
        );
    }


    // =====================================
    // ADD EXISTING POST TO SERIES
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Post(':seriesId/posts/:postId')
    async addPostToSeries(
        @Param('seriesId', ParseIntPipe) seriesId: number,
        @Param('postId', ParseIntPipe) postId: number,
        @Req() req: any,
    ) {
        const userId = Number(req.user?.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new UnauthorizedException(
                'Invalid authenticated user',
            );
        }

        return this.seriesService.addPostToSeries(
            userId,
            seriesId,
            postId,
        );
    }



    // =====================================
    // GET ALL SERIES
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get()
    async getAllSeries(@Req() req: any) {
        const userId = Number(req.user?.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new UnauthorizedException(
                'Invalid authenticated user',
            );
        }

        return this.seriesService.getAllSeries(userId);
    }

    // =====================================
    // GET SINGLE SERIES
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get(':seriesId')
    async getSeriesById(
        @Param('seriesId', ParseIntPipe) seriesId: number,
        @Req() req: any,
    ) {
        const userId = Number(req.user?.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new UnauthorizedException(
                'Invalid authenticated user',
            );
        }

        return this.seriesService.getSeriesById(
            userId,
            seriesId,
        );
    }


    // =====================================
    // DELETE SERIES
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Delete(':seriesId')
    async deleteSeries(
        @Param('seriesId', ParseIntPipe) seriesId: number,
        @Req() req: any,
    ) {
        const userId = Number(req.user?.userId);

        if (!Number.isInteger(userId) || userId <= 0) {
            throw new UnauthorizedException(
                'Invalid authenticated user',
            );
        }

        return this.seriesService.deleteSeries(
            userId,
            seriesId,
        );
    }



}
