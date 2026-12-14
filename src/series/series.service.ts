
import {
    Injectable,
    BadRequestException,
    NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { CreateSeriesDto } from './dto/create-series.dto';
import { Temporal } from '@js-temporal/polyfill';
import { UpdateSeriesDto } from './dto/update-series.dto';
import { PostsService } from '../posts/posts.service';

@Injectable()
export class SeriesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly postsService: PostsService,
    ) { }

    // CREATE SERIES
    async createSeries(
        userId: number,
        dto: CreateSeriesDto,
    ) {
        if (!Number.isInteger(userId) || userId <= 0) {
            throw new BadRequestException('Invalid user ID');
        }

        return this.prisma.client.orm.public.Series.create({
            userId,
            name: dto.name.trim(),
            description: dto.description?.trim() || null,
            coverImage: dto.coverImage?.trim() || null,
        });
    }

    async validateSeriesOwnership(
        userId: number,
        seriesId: number,
    ) {
        if (
            !Number.isInteger(seriesId) ||
            seriesId <= 0
        ) {
            throw new BadRequestException('Invalid series ID');
        }

        const series = await this.prisma.client.orm.public.Series
            .where({
                id: seriesId,
                userId,
                deletedAt: null,
            })
            .first();

        if (!series) {
            throw new NotFoundException(
                'Series not found or you do not have permission to access it',
            );
        }

        return series;
    }


    async updateSeriesPost(
        userId: number,
        seriesId: number,
        postId: number,
        dto: { caption?: string },
    ) {
        // 1. Validate Series ownership
        await this.validateSeriesOwnership(userId, seriesId);

        // 2. Check that Post belongs to this user and Series
        const post = await this.prisma.client.orm.public.Post
            .where({
                id: postId,
                userId,
                seriesId,
                deletedAt: null,
            })
            .first();

        if (!post) {
            throw new NotFoundException(
                'Post not found in this Series',
            );
        }

        // 3. Only IMAGE and VIDEO posts are allowed
        if (
            post.postType !== 'IMAGE' &&
            post.postType !== 'VIDEO'
        ) {
            throw new BadRequestException(
                'Only Image and Video posts can be updated inside a Series',
            );
        }

        // 4. Validate update data
        if (dto.caption === undefined) {
            throw new BadRequestException(
                'Please provide caption to update',
            );
        }

        // 5. Update caption
        await this.prisma.client.orm.public.Post
            .where({
                id: postId,
                userId,
                seriesId,
                deletedAt: null,
            })
            .update({
                caption: dto.caption.trim() || null,
            });

        // 6. Return updated Post
        const updatedPost = await this.prisma.client.orm.public.Post
            .where({
                id: postId,
                userId,
                seriesId,
                deletedAt: null,
            })
            .first();

        return {
            success: true,
            message: 'Series post updated successfully',
            post: updatedPost,
        };
    }


    async deleteSeriesPost(
        userId: number,
        seriesId: number,
        postId: number,
    ) {
        // 1. Validate Series ownership
        await this.validateSeriesOwnership(userId, seriesId);

        // 2. Check Post belongs to this Series and User
        const post = await this.prisma.client.orm.public.Post
            .where({
                id: postId,
                userId,
                seriesId,
                deletedAt: null,
            })
            .first();

        if (!post) {
            throw new NotFoundException(
                'Post not found in this Series',
            );
        }

        // 3. Only IMAGE and VIDEO posts are allowed
        if (
            post.postType !== 'IMAGE' &&
            post.postType !== 'VIDEO'
        ) {
            throw new BadRequestException(
                'Only Image and Video posts can be deleted inside a Series',
            );
        }

        // 4. Use existing PostsService delete logic
        return this.postsService.deletePost(
            postId,
            userId,
        );
    }




    // =====================================
    // ADD EXISTING POST TO SERIES
    // =====================================


    async addPostToSeries(
        userId: number,
        seriesId: number,
        postId: number,
    ) {
        if (
            !Number.isInteger(userId) || userId <= 0 ||
            !Number.isInteger(seriesId) || seriesId <= 0 ||
            !Number.isInteger(postId) || postId <= 0
        ) {
            throw new BadRequestException('Invalid ID');
        }

        // CHECK SERIES OWNERSHIP
        const series = await this.prisma.client.orm.public.Series
            .where({
                id: seriesId,
                userId,
                deletedAt: null,
            })
            .first();

        if (!series) {
            throw new NotFoundException('Series not found');
        }

        // CHECK POST OWNERSHIP
        const post = await this.prisma.client.orm.public.Post
            .where({
                id: postId,
                userId,
                deletedAt: null,
            })
            .first();

        if (!post) {
            throw new NotFoundException('Post not found');
        }

        // CHECK POST TYPE
        if (
            post.postType !== 'IMAGE' &&
            post.postType !== 'VIDEO'
        ) {
            throw new BadRequestException(
                'Only Image and Video posts can be added to a Series',
            );
        }

        // CHECK WHETHER POST ALREADY BELONGS TO A SERIES
        if (post.seriesId !== null) {
            throw new BadRequestException(
                'Post already belongs to a Series',
            );
        }

        // ADD POST TO SERIES
        const updatedPost = await this.prisma.client.orm.public.Post
            .where({
                id: postId,
                userId,
                deletedAt: null,
            })
            .update({
                seriesId,
            });

        // GET POST MEDIA
        const media = await this.prisma.client.orm.public.PostMedia
            .where({
                postId,
            })
            .all();

        // RETURN POST WITH MEDIA
        return {
            success: true,
            message: 'Post added to Series successfully',
            post: {
                ...updatedPost,
                media,
            },
        };
    }


    // =====================================
    // GET ALL SERIES WITH POSTS
    // =====================================


    async getAllSeries(userId: number) {
        if (!Number.isInteger(userId) || userId <= 0) {
            throw new BadRequestException('Invalid user ID');
        }

        // GET ALL USER SERIES
        const seriesList = await this.prisma.client.orm.public.Series
            .where({
                userId,
                deletedAt: null,
            })
            .all();

        if (seriesList.length === 0) {
            return [];
        }

        // GET SERIES IDS
        const seriesIds = seriesList.map(
            (series) => Number(series.id),
        );

        // GET ALL POSTS
        const allPosts = await this.prisma.client.orm.public.Post
            .where((post) => post.seriesId.in(seriesIds))
            .where((post) => post.userId.eq(userId))
            .where((post) => post.deletedAt.isNull())
            .orderBy([
                (post) => post.createdAt.asc(),
                (post) => post.id.asc(),
            ])
            .all();

        // GET MEDIA FOR ALL POSTS
        const postIds = allPosts.map((post) => Number(post.id));

        const allMedia = postIds.length > 0
            ? await this.prisma.client.orm.public.PostMedia
                .where((media) => media.postId.in(postIds))
                .all()
            : [];

        // ATTACH POSTS AND MEDIA TO SERIES
        return seriesList.map((series) => {
            const seriesPosts = allPosts
                .filter(
                    (post) => Number(post.seriesId) === Number(series.id),
                )
                .map((post) => ({
                    ...post,
                    media: allMedia.filter(
                        (media) => Number(media.postId) === Number(post.id),
                    ),
                }));

            return {
                ...series,
                posts: seriesPosts,
                totalPosts: seriesPosts.length,
            };
        });
    }


    // =====================================
    // GET SINGLE SERIES WITH POSTS
    // =====================================



    async getSeriesById(seriesId: number) {
        if (!Number.isInteger(seriesId) || seriesId <= 0) {
            throw new BadRequestException('Invalid ID');
        }

        // Find Series without userId restriction
        const series = await this.prisma.client.orm.public.Series
            .where({
                id: seriesId,
                deletedAt: null,
            })
            .first();

        if (!series) {
            throw new NotFoundException('Series not found');
        }

        // Only public and approved published posts
        const posts = await this.prisma.client.orm.public.Post
            .where({
                userId: series.userId,
                seriesId,
                deletedAt: null,
                status: 'PUBLISHED',
                moderation_status: 'APPROVED',
                visibility: 'PUBLIC',
            })
            .orderBy([
                (post) => post.createdAt.asc(),
                (post) => post.id.asc(),
            ])
            .all();

        // Fetch media
        const postIds = posts.map((post) => Number(post.id));

        const mediaList = postIds.length > 0
            ? await this.prisma.client.orm.public.PostMedia
                .where((media) => media.postId.in(postIds))
                .all()
            : [];

        // Attach media to posts
        const postsWithMedia = posts.map((post) => ({
            ...post,
            media: mediaList.filter(
                (media) => Number(media.postId) === Number(post.id),
            ),
        }));

        return {
            ...series,
            posts: postsWithMedia,
            totalPosts: postsWithMedia.length,
        };
    }


    // =====================================
    // DELETE SERIES (SOFT DELETE)
    // =====================================

    async deleteSeries(
        userId: number,
        seriesId: number,
    ) {
        if (
            !Number.isInteger(userId) || userId <= 0 ||
            !Number.isInteger(seriesId) || seriesId <= 0
        ) {
            throw new BadRequestException('Invalid ID');
        }

        const series = await this.prisma.client.orm.public.Series
            .where({
                id: seriesId,
                userId,
                deletedAt: null,
            })
            .first();

        if (!series) {
            throw new NotFoundException('Series not found');
        }

        const posts = await this.prisma.client.orm.public.Post
            .where({
                userId,
                seriesId,
                deletedAt: null,
            })
            .all();

        for (const post of posts) {
            await this.prisma.client.orm.public.Post
                .where({
                    id: post.id,
                    userId,
                    seriesId,
                    deletedAt: null,
                })
                .update({
                    seriesId: null,
                });
        }

        await this.prisma.client.orm.public.Series
            .where({
                id: seriesId,
                userId,
                deletedAt: null,
            })
            .update({
                deletedAt: Temporal.Now.instant(),
            });

        return {
            success: true,
            message: 'Series deleted successfully',
            detachedPosts: posts.length,
        };
    }

}
