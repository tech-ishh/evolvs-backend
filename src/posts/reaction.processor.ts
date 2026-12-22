
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { PostsGateway } from './posts.gateway';

type ReactionJobData = {
    action:
    | 'ADD_REACTION'
    | 'REMOVE_REACTION'
    | 'MARK_LEARNED'
    | 'UNMARK_LEARNED';

    postId: number;
    userId: number;

    reactionType?: 'APPRECIATE' | 'HELPFUL';
};

@Processor('reactions')
@Injectable()
export class ReactionProcessor extends WorkerHost {
    constructor(
        private readonly prisma: PrismaService,
        private readonly postsGateway: PostsGateway,
    ) {
        super();
    }

    async process(job: Job<ReactionJobData>): Promise<any> {
        const { action, postId, userId, reactionType } = job.data;

        // Check post exists
        const post = await this.prisma.client.orm.public.Post
            .where({
                id: postId,
                deletedAt: null,
            })
            .first();

        if (!post) {
            throw new NotFoundException('Post not found');
        }

        // ADD REACTION
        if (action === 'ADD_REACTION') {
            if (!reactionType) {
                throw new Error('Reaction type is required');
            }

            const existingReaction =
                await this.prisma.client.orm.public.PostReaction
                    .where({
                        postId,
                        userId,
                        reactionType,
                    })
                    .first();

            if (!existingReaction) {
                await this.prisma.client.orm.public.PostReaction.create({
                    postId,
                    userId,
                    reactionType,
                });
            }

            const reactions =
                await this.prisma.client.orm.public.PostReaction
                    .where({ postId })
                    .all();

            const reactionCounts = {
                APPRECIATE: reactions.filter(
                    (item) => item.reactionType === 'APPRECIATE',
                ).length,
                HELPFUL: reactions.filter(
                    (item) => item.reactionType === 'HELPFUL',
                ).length,
            };

            this.postsGateway.emitPostUpdate({
                type: 'REACTION_UPDATED',
                postId,
                userId,
                reactionType,
                reactionCounts,
            });

            return { success: true, action, reactionCounts };
        }

        // REMOVE REACTION
        if (action === 'REMOVE_REACTION') {
            if (!reactionType) {
                throw new Error('Reaction type is required');
            }

            const existingReaction =
                await this.prisma.client.orm.public.PostReaction
                    .where({
                        postId,
                        userId,
                        reactionType,
                    })
                    .first();

            if (!existingReaction) {
                throw new NotFoundException('Reaction not found');
            }

            await this.prisma.client.orm.public.PostReaction
                .where({
                    postId,
                    userId,
                    reactionType,
                })
                .delete();

            const reactions =
                await this.prisma.client.orm.public.PostReaction
                    .where({ postId })
                    .all();

            const reactionCounts = {
                APPRECIATE: reactions.filter(
                    (item) => item.reactionType === 'APPRECIATE',
                ).length,
                HELPFUL: reactions.filter(
                    (item) => item.reactionType === 'HELPFUL',
                ).length,
            };

            this.postsGateway.emitPostUpdate({
                type: 'REACTION_DELETED',
                postId,
                userId,
                reactionType,
                reactionCounts,
            });

            return { success: true, action, reactionCounts };
        }

        // MARK LEARNED
        if (action === 'MARK_LEARNED') {
            const existingLearning =
                await this.prisma.client.orm.public.PostLearning
                    .where({
                        postId,
                        userId,
                    })
                    .first();

            if (existingLearning) {
                return {
                    success: true,
                    message: 'Post is already marked as learned',
                };
            }

            await this.prisma.client.orm.public.PostLearning.create({
                postId,
                userId,
            });

            const learningRecords =
                await this.prisma.client.orm.public.PostLearning
                    .where({ postId })
                    .all();

            this.postsGateway.emitPostUpdate({
                type: 'LEARNING_UPDATED',
                postId,
                userId,
                isLearned: true,
                learningCount: learningRecords.length,
            });

            return {
                success: true,
                message: 'Post marked as learned',
            };
        }

        // UNMARK LEARNED
        if (action === 'UNMARK_LEARNED') {
            const existingLearning =
                await this.prisma.client.orm.public.PostLearning
                    .where({
                        postId,
                        userId,
                    })
                    .first();

            if (!existingLearning) {
                throw new NotFoundException(
                    'Post is not marked as learned',
                );
            }

            await this.prisma.client.orm.public.PostLearning
                .where({
                    postId,
                    userId,
                })
                .delete();

            const learningRecords =
                await this.prisma.client.orm.public.PostLearning
                    .where({ postId })
                    .all();

            this.postsGateway.emitPostUpdate({
                type: 'LEARNING_UPDATED',
                postId,
                userId,
                isLearned: false,
                learningCount: learningRecords.length,
            });

            return {
                success: true,
                message: 'Post unmarked as learned',
            };
        }

        throw new Error(`Unsupported reaction job action: ${action}`);
    }
}
