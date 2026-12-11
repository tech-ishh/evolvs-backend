
import {
    Injectable,
    Inject,
    BadRequestException,
    ForbiddenException,
    NotFoundException,
    InternalServerErrorException,
} from '@nestjs/common';

import { extname } from 'node:path';

import { PrismaService } from '../prisma/prisma.service';
import { Temporal } from '@js-temporal/polyfill';
import { NotificationsService } from '../notifications/notifications.service';
import { PostsGateway } from '../posts/posts.gateway';

import { v2 as cloudinary } from 'cloudinary';

@Injectable()
export class MessagingService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notificationsService: NotificationsService,
        private readonly postsGateway: PostsGateway,

        @Inject('CLOUDINARY')
        private readonly cloudinaryClient: typeof cloudinary,
    ) { }

    private async getConnectionStatus(
        userA: number,
        userB: number,
    ): Promise<boolean> {
        const [forward, backward] = await Promise.all([
            this.prisma.client.orm.public.Connection
                .where({
                    requesterId: userA,
                    receiverId: userB,
                    status: 'ACCEPTED',
                })
                .first(),

            this.prisma.client.orm.public.Connection
                .where({
                    requesterId: userB,
                    receiverId: userA,
                    status: 'ACCEPTED',
                })
                .first(),
        ]);

        return Boolean(forward || backward);
    }

    private async getParticipant(
        conversationId: number,
        userId: number,
    ) {
        return this.prisma.client.orm.public.ConversationParticipant
            .where({ conversationId, userId })
            .first();
    }

    private async ensureParticipant(
        conversationId: number,
        userId: number,
    ) {
        const participant = await this.getParticipant(
            conversationId,
            userId,
        );

        if (!participant) {
            throw new ForbiddenException(
                'You are not a participant of this conversation',
            );
        }

        return participant;
    }

    private async getConversationParticipants(
        conversationId: number,
    ) {
        return this.prisma.client.orm.public.ConversationParticipant
            .where({ conversationId })
            .all();
    }

    // 1. Search accepted connections
    async searchConnections(
        currentUserId: number,
        search: string,
    ) {
        const term = String(search ?? '').trim().toLowerCase();
        const normalizedTerm = term.startsWith('@')
            ? term.slice(1)
            : term;

        if (!normalizedTerm) {
            throw new BadRequestException(
                'Search query is required',
            );
        }

        const [sent, received] = await Promise.all([
            this.prisma.client.orm.public.Connection
                .where({
                    requesterId: currentUserId,
                    status: 'ACCEPTED',
                })
                .all(),

            this.prisma.client.orm.public.Connection
                .where({
                    receiverId: currentUserId,
                    status: 'ACCEPTED',
                })
                .all(),
        ]);

        const ids = new Set<number>();

        for (const connection of sent) {
            ids.add(Number(connection.receiverId));
        }

        for (const connection of received) {
            ids.add(Number(connection.requesterId));
        }

        ids.delete(currentUserId);

        const data = [];

        for (const userId of ids) {
            const user = await this.prisma.client.orm.public.User
                .where({ id: userId })
                .first();

            if (!user) continue;

            const profile =
                await this.prisma.client.orm.public.UserProfile
                    .where({ userId })
                    .first();

            if (!profile) continue;

            const name = String(user.name ?? '');
            const email = String(user.email ?? '');
            const username = String(profile.username ?? '');

            const matches =
                name.toLowerCase().includes(normalizedTerm) ||
                email.toLowerCase().includes(normalizedTerm) ||
                username.toLowerCase().includes(normalizedTerm);

            if (!matches) continue;

            data.push({
                userId,
                name,
                username,
                avatarUrl: profile.avatarUrl ?? null,
            });
        }

        data.sort((a, b) => a.name.localeCompare(b.name));

        return {
            success: true,
            count: data.length,
            data,
        };
    }

    // 2. Get my conversations
    async getConversations(currentUserId: number) {
        const myParticipants =
            await this.prisma.client.orm.public.ConversationParticipant
                .where({ userId: currentUserId })
                .all();

        const data = [];

        for (const participant of myParticipants) {
            const conversationId = Number(participant.conversationId);

            const conversation =
                await this.prisma.client.orm.public.Conversation
                    .where({ id: conversationId })
                    .first();

            if (!conversation) continue;

            const participants =
                await this.getConversationParticipants(conversationId);

            const otherParticipants = participants.filter(
                (p) => Number(p.userId) !== currentUserId,
            );

            const otherUsers = [];

            for (const p of otherParticipants) {
                const userId = Number(p.userId);

                const user = await this.prisma.client.orm.public.User
                    .where({ id: userId })
                    .first();

                const profile =
                    await this.prisma.client.orm.public.UserProfile
                        .where({ userId })
                        .first();

                if (user) {
                    otherUsers.push({
                        userId,
                        name: user.name,
                        username: profile?.username ?? null,
                        avatarUrl: profile?.avatarUrl ?? null,
                    });
                }
            }

            const allMessages =
                await this.prisma.client.orm.public.Message
                    .where({ conversationId })
                    .all();

            const messages = allMessages
                .filter((m) => !m.deletedAt)
                .sort(
                    (a, b) =>
                        new Date(String(b.createdAt)).getTime() -
                        new Date(String(a.createdAt)).getTime()
                );

            const unreadCount = messages.filter(
                (m) =>
                    Number(m.senderId) !== currentUserId &&
                    !m.isRead,
            ).length;

            data.push({
                conversationId,
                createdAt: conversation.createdAt,
                updatedAt: conversation.updatedAt,
                participants: otherUsers,
                lastMessage: messages[0] ?? null,
                unreadCount,
            });
        }

        data.sort(
            (a, b) =>
                new Date(String(b.updatedAt)).getTime() -
                new Date(String(a.updatedAt)).getTime()
        );

        return {
            success: true,
            count: data.length,
            data,
        };
    }

    // 3. Start a conversation or return existing one
    async startConversation(
        currentUserId: number,
        receiverId: number,
    ) {
        if (
            !Number.isInteger(receiverId) ||
            receiverId <= 0 ||
            receiverId === currentUserId
        ) {
            throw new BadRequestException(
                'A valid receiver ID is required',
            );
        }

        const isConnected = await this.getConnectionStatus(
            currentUserId,
            receiverId,
        );

        if (!isConnected) {
            throw new ForbiddenException(
                'You can message accepted connections only',
            );
        }

        const receiver = await this.prisma.client.orm.public.User
            .where({ id: receiverId })
            .first();

        if (!receiver) {
            throw new NotFoundException('Receiver not found');
        }

        const myParticipants =
            await this.prisma.client.orm.public.ConversationParticipant
                .where({ userId: currentUserId })
                .all();

        for (const participant of myParticipants) {
            const conversationId = Number(participant.conversationId);

            const participants =
                await this.getConversationParticipants(conversationId);

            if (
                participants.length === 2 &&
                participants.some(
                    (p) => Number(p.userId) === receiverId,
                )
            ) {
                const conversation =
                    await this.prisma.client.orm.public.Conversation
                        .where({ id: conversationId })
                        .first();

                if (conversation) {
                    return {
                        success: true,
                        message: 'Conversation already exists',
                        created: false,
                        data: conversation,
                    };
                }
            }
        }

        const conversation =
            await this.prisma.client.orm.public.Conversation.create({});

        await this.prisma.client.orm.public.ConversationParticipant
            .create({
                conversationId: conversation.id,
                userId: currentUserId,
            });

        await this.prisma.client.orm.public.ConversationParticipant
            .create({
                conversationId: conversation.id,
                userId: receiverId,
            });

        return {
            success: true,
            message: 'Conversation created successfully',
            created: true,
            data: conversation,
        };
    }

    // 4. Get conversation details
    async getConversation(
        currentUserId: number,
        conversationId: number,
    ) {
        await this.ensureParticipant(
            conversationId,
            currentUserId,
        );

        const conversation =
            await this.prisma.client.orm.public.Conversation
                .where({ id: conversationId })
                .first();

        if (!conversation) {
            throw new NotFoundException('Conversation not found');
        }

        const participants =
            await this.getConversationParticipants(conversationId);

        const data = [];

        for (const participant of participants) {
            const userId = Number(participant.userId);

            const user = await this.prisma.client.orm.public.User
                .where({ id: userId })
                .first();

            const profile =
                await this.prisma.client.orm.public.UserProfile
                    .where({ userId })
                    .first();

            if (user) {
                data.push({
                    userId,
                    name: user.name,
                    email: user.email,
                    username: profile?.username ?? null,
                    avatarUrl: profile?.avatarUrl ?? null,
                    joinedAt: participant.joinedAt,
                });
            }
        }

        return {
            success: true,
            data: {
                ...conversation,
                participants: data,
            },
        };
    }

    // 5. Get conversation messages

    async getMessages(
        currentUserId: number,
        conversationId: number,
        limit = 50,
        offset = 0,
    ) {
        await this.ensureParticipant(
            conversationId,
            currentUserId,
        );

        const conversation =
            await this.prisma.client.orm.public.Conversation
                .where({ id: conversationId })
                .first();

        if (!conversation) {
            throw new NotFoundException('Conversation not found');
        }

        const allMessages =
            await this.prisma.client.orm.public.Message
                .where({ conversationId })
                .all();

        const filtered = allMessages
            .filter((m) => !m.deletedAt)
            .sort(
                (a, b) =>
                    new Date(String(a.createdAt)).getTime() -
                    new Date(String(b.createdAt)).getTime(),
            );

        const safeOffset = Math.max(0, offset);
        const safeLimit = Math.min(Math.max(1, limit), 100);

        const messages = filtered.slice(
            safeOffset,
            safeOffset + safeLimit,
        );

        const messagesWithAttachments = await Promise.all(
            messages.map(async (message) => {
                const attachment =
                    await this.prisma.client.orm.public.MessageAttachment
                        .where({ messageId: message.id })
                        .first();

                return {
                    ...message,
                    attachment: attachment
                        ? {
                            ...attachment,
                            fileSize: String(attachment.fileSize),
                        }
                        : null,
                };
            }),
        );

        return {
            success: true,
            count: filtered.length,
            limit: safeLimit,
            offset: safeOffset,
            data: messagesWithAttachments,
        };
    }



    async sendAttachment(
        currentUserId: number,
        conversationId: number,
        file: {
            buffer: Buffer;
            originalname: string;
            mimetype: string;
            size: number;
        },
        content = '',
    ) {
        // Check conversation participant
        await this.ensureParticipant(conversationId, currentUserId);

        const text = String(content ?? '').trim();

        if (text.length > 5000) {
            throw new BadRequestException(
                'Message cannot exceed 5000 characters',
            );
        }

        // Upload file to Cloudinary
        const uploadedFile = await this.uploadMessageAttachment(file);

        // Create message
        const message = await this.prisma.client.orm.public.Message.create({
            conversationId,
            senderId: currentUserId,
            content: text,
            messageType: uploadedFile.mediaType,
        });

        // Save attachment metadata
        const attachment =
            await this.prisma.client.orm.public.MessageAttachment.create({
                messageId: message.id,
                mediaType: uploadedFile.mediaType,
                fileName: uploadedFile.fileName,
                fileUrl: uploadedFile.fileUrl,
                publicId: uploadedFile.publicId,
                mimeType: uploadedFile.mimeType,
                fileSize: uploadedFile.fileSize,
                thumbnailUrl: uploadedFile.thumbnailUrl,
            });

        // Update conversation timestamp
        await this.prisma.client.orm.public.Conversation
            .where({ id: conversationId })
            .update({ updatedAt: Temporal.Now.instant() });

        // Notify receiver
        const participants =
            await this.getConversationParticipants(conversationId);

        const receiver = participants.find(
            (p) => Number(p.userId) !== currentUserId,
        );

        if (receiver) {
            const receiverId = Number(receiver.userId);

            this.postsGateway.emitNewMessage(receiverId, {
                conversationId,
                message: {
                    id: message.id,
                    senderId: currentUserId,
                    content: text,
                    messageType: uploadedFile.mediaType,
                    attachment: {
                        ...attachment,
                        fileSize: String(attachment.fileSize),
                    },
                    createdAt: message.createdAt,
                },
            });

            await this.notificationsService.createMessageNotification(
                receiverId,
                currentUserId,
                conversationId,
            );
        }

        return {
            success: true,
            message: 'Attachment sent successfully',
            data: {
                ...message,
                attachment: {
                    ...attachment,
                    fileSize: String(attachment.fileSize),
                },
            },
        };
    }

    // 6. Send a message


    // Send text-only message
    async sendMessage(
        currentUserId: number,
        conversationId: number,
        content: string,
    ) {
        await this.ensureParticipant(
            conversationId,
            currentUserId,
        );

        const text = String(content ?? '').trim();

        if (!text) {
            throw new BadRequestException(
                'Message content is required',
            );
        }

        if (text.length > 5000) {
            throw new BadRequestException(
                'Message cannot exceed 5000 characters',
            );
        }

        // Save text message
        const message =
            await this.prisma.client.orm.public.Message.create({
                conversationId,
                senderId: currentUserId,
                content: text,
            });

        // Update conversation timestamp
        await this.prisma.client.orm.public.Conversation
            .where({ id: conversationId })
            .update({
                updatedAt: Temporal.Now.instant(),
            });

        // Get participants
        const participants =
            await this.getConversationParticipants(conversationId);

        // Find receiver
        const receiver = participants.find(
            (participant) =>
                Number(participant.userId) !== currentUserId,
        );

        if (receiver) {
            const receiverId = Number(receiver.userId);

            // Existing Socket.IO event
            this.postsGateway.emitNewMessage(receiverId, {
                conversationId,
                message: {
                    id: message.id,
                    senderId: currentUserId,
                    content: text,
                    messageType: 'TEXT',
                    attachment: null,
                    createdAt: message.createdAt,
                },
            });

            // Existing notification
            await this.notificationsService.createMessageNotification(
                receiverId,
                currentUserId,
                conversationId,
            );
        }

        return {
            success: true,
            message: 'Message sent successfully',
            data: {
                ...message,
                messageType: 'TEXT',
                attachment: null,
            },
        };
    }

    // 7. Mark incoming messages as read
    async markMessagesRead(
        currentUserId: number,
        conversationId: number,
    ) {
        await this.ensureParticipant(
            conversationId,
            currentUserId,
        );

        const allMessages =
            await this.prisma.client.orm.public.Message
                .where({ conversationId })
                .all();

        let updatedCount = 0;

        for (const message of allMessages) {
            if (
                Number(message.senderId) !== currentUserId &&
                !message.isRead &&
                !message.deletedAt
            ) {
                await this.prisma.client.orm.public.Message
                    .where({ id: message.id })
                    .update({ isRead: true });

                updatedCount++;
            }
        }

        return {
            success: true,
            message: 'Messages marked as read',
            updatedCount,
        };
    }


    async uploadMessageAttachment(
        file: {
            buffer: Buffer;
            originalname: string;
            mimetype: string;
            size: number;
        },
    ) {
        if (!file?.buffer) {
            throw new BadRequestException('Please select a file');
        }


        const mimeType = String(file.mimetype ?? '').toLowerCase();

        const extension = extname(file.originalname).toLowerCase();

        const allowedExtensions: Record<string, string[]> = {
            IMAGE: ['.jpg', '.jpeg', '.png', '.webp'],

            VIDEO: [
                '.mp4',
                '.webm',
                '.mov',
                '.avi',
                '.mkv',
                '.3gp',
                '.ogg',
                '.flv',
                '.mpeg',
            ],

            DOCUMENT: [
                '.pdf',
                '.doc',
                '.docx',
                '.txt',
                '.csv',
                '.xls',
                '.xlsx',
                '.ppt',
                '.pptx',
            ],
        };

        let mediaType: 'IMAGE' | 'VIDEO' | 'DOCUMENT';
        let resourceType: 'image' | 'video' | 'raw';
        let maxSize: number;

        const allowedImages = [
            'image/jpeg',
            'image/png',
            'image/webp',
        ];

        const allowedVideos = [
            'video/mp4',
            'video/webm',
            'video/quicktime',
            'video/x-msvideo',
            'video/x-matroska',
            'video/3gpp',
            'video/ogg',
            'video/x-flv',
            'video/mpeg',
        ];

        const allowedDocuments = [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'text/plain',
            'text/csv',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ];

        if (allowedImages.includes(mimeType)) {
            mediaType = 'IMAGE';
            resourceType = 'image';
            maxSize = 100 * 1024 * 1024;
        } else if (allowedVideos.includes(mimeType)) {
            mediaType = 'VIDEO';
            resourceType = 'video';
            maxSize = 500 * 1024 * 1024;
        } else if (allowedDocuments.includes(mimeType)) {
            mediaType = 'DOCUMENT';
            resourceType = 'raw';
            maxSize = 50 * 1024 * 1024;
        } else {
            throw new BadRequestException(
                'Unsupported file type. Please upload a valid image, video or document.',
            );
        }

        if (!allowedExtensions[mediaType].includes(extension)) {
            throw new BadRequestException(
                'File extension does not match the allowed file type.',
            );
        }

        if (file.size > maxSize) {
            throw new BadRequestException(
                `File size exceeds the allowed limit for ${mediaType}`,
            );
        }

        const result = await new Promise<any>((resolve, reject) => {
            const stream = this.cloudinaryClient.uploader.upload_stream(
                {
                    folder: 'evolv/chat',
                    resource_type: resourceType,
                },
                (error, uploadResult) => {
                    if (error) {
                        reject(error);
                        return;
                    }

                    if (!uploadResult?.secure_url) {
                        reject(new Error('Cloudinary upload failed'));
                        return;
                    }

                    resolve(uploadResult);
                },
            );

            stream.end(file.buffer);
        }).catch((error) => {
            console.error('Chat Cloudinary upload failed:', error);

            throw new InternalServerErrorException(
                'Failed to upload chat attachment',
            );
        });

        return {
            mediaType,
            fileName: file.originalname,
            fileUrl: result.secure_url,
            publicId: result.public_id,
            mimeType,
            fileSize: BigInt(file.size),
            thumbnailUrl:
                mediaType === 'IMAGE' ? result.secure_url : null,
        };
    }

}
