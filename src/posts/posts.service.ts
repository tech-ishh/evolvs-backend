
import {
  Injectable,
  Inject,
  BadRequestException,
  NotFoundException,
  InternalServerErrorException,

} from '@nestjs/common';

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'crypto';



import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Temporal } from '@js-temporal/polyfill';
import { v2 as cloudinary } from 'cloudinary';
import { PrismaService } from '../prisma/prisma.service';
import { PostsGateway } from './posts.gateway';
import { NotificationsService } from '../notifications/notifications.service';

type UploadedMediaFile = {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
};

@Injectable()
export class PostsService {

  constructor(
    private readonly prisma: PrismaService,

    @Inject('CLOUDINARY')
    private readonly cloudinaryClient: typeof cloudinary,

    @InjectQueue('posts')
    private readonly postsQueue: Queue,

    @InjectQueue('reactions')
    private readonly reactionsQueue: Queue,

    private readonly postsGateway: PostsGateway,

    private readonly notificationsService: NotificationsService,
  ) { }


  // =====================================
  // POST SHARE ENCRYPTION
  // =====================================

  private readonly shareAlgorithm = 'aes-256-gcm';
  private readonly shareIvLength = 12;
  private readonly shareAuthTagLength = 16;

  private getPostShareEncryptionKey(): Buffer {
    const secret = process.env.POST_SHARE_ENCRYPTION_KEY;

    if (!secret || !/^[0-9a-fA-F]{64}$/.test(secret)) {
      throw new InternalServerErrorException(
        'Invalid POST_SHARE_ENCRYPTION_KEY configuration',
      );
    }

    return Buffer.from(secret, 'hex');
  }

  encryptPostId(postId: number | string): string {
    if (
      postId === null ||
      postId === undefined ||
      String(postId).trim() === ''
    ) {
      throw new BadRequestException('Invalid post ID');
    }

    const key = this.getPostShareEncryptionKey();
    const iv = randomBytes(this.shareIvLength);

    const cipher = createCipheriv(
      this.shareAlgorithm,
      key,
      iv,
    );

    const payload = JSON.stringify({
      postId: String(postId),
      purpose: 'post-share',
    });

    const encrypted = Buffer.concat([
      cipher.update(payload, 'utf8'),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    return Buffer.concat([
      iv,
      authTag,
      encrypted,
    ]).toString('base64url');
  }

  decryptPostId(token: string): string {
    try {
      if (!token || typeof token !== 'string') {
        throw new Error('Invalid token');
      }

      const key = this.getPostShareEncryptionKey();
      const data = Buffer.from(token, 'base64url');

      if (
        data.length <=
        this.shareIvLength + this.shareAuthTagLength
      ) {
        throw new Error('Invalid token length');
      }

      const iv = data.subarray(0, this.shareIvLength);

      const authTag = data.subarray(
        this.shareIvLength,
        this.shareIvLength + this.shareAuthTagLength,
      );

      const encrypted = data.subarray(
        this.shareIvLength + this.shareAuthTagLength,
      );

      const decipher = createDecipheriv(
        this.shareAlgorithm,
        key,
        iv,
      );

      decipher.setAuthTag(authTag);

      const decrypted = Buffer.concat([
        decipher.update(encrypted),
        decipher.final(),
      ]);

      const payload = JSON.parse(decrypted.toString('utf8'));

      if (
        payload.purpose !== 'post-share' ||
        typeof payload.postId !== 'string' ||
        !payload.postId.trim()
      ) {
        throw new Error('Invalid payload');
      }

      return payload.postId;
    } catch {
      throw new BadRequestException(
        'Invalid or tampered share link',
      );
    }
  }


  // =====================================
  // ADD BACKGROUND JOB TO QUEUE
  // =====================================

  async enqueuePostJob(
    postId: number,
    userId: number,
  ) {
    console.log('➡️ Adding post job to queue:', {
      postId,
      userId,
    });

    try {
      const job = await this.postsQueue.add(
        'post-created',
        {
          postId,
          userId,
        },
        {
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 1000,
          },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      );

      console.log('✅ Post job added to queue:', job.id);

      return job;
    } catch (error) {
      console.error('❌ Failed to add post job to queue:', error);
      throw error;
    }
  }

  // =====================================
  // ADD MODERATION JOB TO QUEUE
  // =====================================

  async enqueueModerationJob(
    postId: number,
    userId: number,
  ) {
    console.log('Adding moderation job to queue:', {
      postId,
      userId,
    });

    return this.postsQueue.add(
      'moderation-post-created',
      {
        postId,
        userId,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    );
  }

  // =====================================
  // ADD VIDEO MODERATION JOB TO QUEUE
  // =====================================

  async enqueueVideoModerationJob(
    postId: number,
    userId: number,
  ) {
    console.log('Adding video moderation job to queue:', {
      postId,
      userId,
    });

    return this.postsQueue.add(
      'video-moderation-created',
      {
        postId,
        userId,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    );
  }

  private async getUserSkillCategories(userId: number) {
    const userSkills = await this.prisma.client.orm.public.UserSkill
      .where({ userId })
      .all();

    const skillIds = [...new Set(userSkills.map((item) => item.skillId))];

    if (skillIds.length === 0) {
      return [];
    }

    const skills = await this.prisma.client.orm.public.Skill
      .where((skill) => skill.id.in(skillIds))
      .all();

    const categoryIds = [
      ...new Set(skills.map((skill) => skill.categoryId)),
    ];

    if (categoryIds.length === 0) {
      return [];
    }

    const categories = await this.prisma.client.orm.public.SkillCategory
      .where((category) => category.id.in(categoryIds))
      .all();

    return categories;
  }

  private async savePostSkills(
    postId: number,
    skillIds: number[],
  ) {
    const uniqueSkillIds = [...new Set(skillIds)];

    if (uniqueSkillIds.length === 0) {
      return [];
    }

    // Fetch selected skills
    const skills = await this.prisma.client.orm.public.Skill
      .where((skill) => skill.id.in(uniqueSkillIds))
      .all();

    // Validate selected skill IDs
    if (skills.length !== uniqueSkillIds.length) {
      throw new BadRequestException(
        'One or more selected skills are invalid',
      );
    }

    // Save selected skills with post ID
    for (const skillId of uniqueSkillIds) {
      await this.prisma.client.orm.public.PostSkill.create({
        postId,
        skillId,
      });
    }

    // Return actual selected skills, not categories
    return skills.map((skill) => ({
      id: skill.id,
      name: skill.name,
    }));
  }

  // =====================================
  // VALIDATE IMAGE
  // =====================================

  private validateImage(
    file: UploadedMediaFile | undefined,
  ): asserts file is UploadedMediaFile {
    if (!file?.buffer || file.size <= 0) {
      throw new BadRequestException('Please select an image');
    }

    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Unsupported image format. Allowed formats: JPG, JPEG, PNG and WEBP',
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException(
        'Image size must not exceed 5 MB',
      );
    }
  }

  // =====================================
  // VALIDATE VIDEO
  // =====================================

  private validateVideo(
    file: UploadedMediaFile | undefined,
  ): asserts file is UploadedMediaFile {
    if (!file?.buffer || file.size <= 0) {
      throw new BadRequestException('Please select a video');
    }

    const allowedMimeTypes = [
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

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Unsupported video format. Allowed formats: MP4, WEBM, MOV, AVI, MKV, 3GP, OGV, FLV and MPEG',
      );
    }

    if (file.size > 100 * 1024 * 1024) {
      throw new BadRequestException(
        'Video size must not exceed 100 MB',
      );
    }
  }

  // =====================================
  // UPLOAD IMAGE TO CLOUDINARY
  // =====================================

  private async uploadImageToCloudinary(
    buffer: Buffer,
    postId: number,
  ): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const stream = this.cloudinaryClient.uploader.upload_stream(
        {
          folder: `evolv/posts/images/post_${postId}`,
          resource_type: 'image',
        },
        (error, result) => {
          if (error) {
            reject(error);
            return;
          }

          if (!result?.secure_url) {
            reject(new Error('Cloudinary returned no image URL'));
            return;
          }

          resolve(result.secure_url);
        },
      );

      stream.end(buffer);
    });
  }

  // =====================================
  // UPLOAD VIDEO TO CLOUDINARY
  // =====================================

  private async uploadVideoToCloudinary(
    buffer: Buffer,
    postId: number,
  ): Promise<string> {
    const startTime = Date.now();

    console.log('[VIDEO UPLOAD] Cloudinary upload started:', {
      postId,
      fileSizeMB: Number((buffer.length / (1024 * 1024)).toFixed(2)),
      startedAt: new Date().toISOString(),
    });

    return new Promise<string>((resolve, reject) => {
      const stream = this.cloudinaryClient.uploader.upload_stream(
        {
          folder: `evolv/posts/videos/post_${postId}`,
          resource_type: 'video',
        },
        (error, result) => {
          const duration = Date.now() - startTime;

          if (error) {
            console.error('[VIDEO UPLOAD] Cloudinary failed:', {
              postId,
              durationMs: duration,
              durationSeconds: (duration / 1000).toFixed(2),
              error,
            });

            reject(error);
            return;
          }

          if (!result?.secure_url) {
            reject(new Error('Cloudinary returned no video URL'));
            return;
          }

          console.log('[VIDEO UPLOAD] Cloudinary upload completed:', {
            postId,
            durationMs: duration,
            durationSeconds: (duration / 1000).toFixed(2),
            uploadedBytes: result.bytes,
            format: result.format,
          });

          resolve(result.secure_url);
        },
      );

      stream.end(buffer);
    });
  }
  // =====================================
  // SAVE MEDIA DETAILS
  // =====================================


  private async savePostMedia(
    postId: number,
    mediaUrl: string,
    mediaType: 'IMAGE' | 'VIDEO',
  ) {
    const startTime = Date.now();

    console.log('[POST MEDIA] Database save started:', {
      postId,
      mediaType,
      startedAt: new Date().toISOString(),
    });

    try {
      const media = await this.prisma.client.orm.public.PostMedia.create({
        postId,
        mediaType,
        mediaUrl,
        position: 0,
      });

      console.log('[POST MEDIA] Database save completed:', {
        postId,
        mediaType,
        durationMs: Date.now() - startTime,
        durationSeconds: (
          (Date.now() - startTime) / 1000
        ).toFixed(2),
      });

      return media;
    } catch (error) {
      console.error('[POST MEDIA] Database save failed:', {
        postId,
        mediaType,
        durationMs: Date.now() - startTime,
        error,
      });

      throw error;
    }
  }



  private async saveMixedPostMedia(
    postId: number,
    mediaUrl: string,
    mediaType: 'IMAGE' | 'VIDEO' | 'DOCUMENT',
    sequence: number,
    file: UploadedMediaFile,
  ) {
    const startTime = Date.now();

    console.log('[MIXED POST MEDIA] Database save started:', {
      postId,
      mediaType,
      sequence,
      fileSizeMB: Number(
        (file.size / (1024 * 1024)).toFixed(2),
      ),
      mimeType: file.mimetype,
      startedAt: new Date().toISOString(),
    });

    try {
      const media = await this.prisma.client.orm.public.PostMedia.create({
        postId,
        mediaType,
        mediaUrl,
        position: 0,
        sequence,
        altText:
          mediaType === 'DOCUMENT'
            ? file.originalname ?? null
            : null,
        metadata: {
          originalName: file.originalname ?? null,
          mimeType: file.mimetype,
          fileSize: file.size,
        },
      });

      console.log('[MIXED POST MEDIA] Database save completed:', {
        postId,
        mediaType,
        sequence,
        durationMs: Date.now() - startTime,
        durationSeconds: (
          (Date.now() - startTime) / 1000
        ).toFixed(2),
      });

      return media;
    } catch (error) {
      console.error('[MIXED POST MEDIA] Database save failed:', {
        postId,
        mediaType,
        sequence,
        durationMs: Date.now() - startTime,
        error,
      });

      throw error;
    }
  }

  // =====================================
  // CREATE POST WITH IMAGE
  // =====================================

  async createPostWithImage(
    userId: number,
    caption: string,
    file: UploadedMediaFile | undefined,
    skillIds: number[] = [],
    seriesId?: number,
  ) {
    this.validateImage(file);

    const post = await this.prisma.client.orm.public.Post.create({
      userId,
      postType: 'IMAGE',
      postKind: 'GENERAL',
      caption: caption?.trim() || null,
      visibility: 'PUBLIC',
      status: 'PUBLISHED',
      moderation_status: 'PENDING',
      publishedAt: Temporal.Now.instant(),
      seriesId: seriesId ?? null,
    });

    const postId = Number(post.id);

    if (!Number.isInteger(postId) || postId <= 0) {
      throw new InternalServerErrorException(
        'Invalid post ID returned from database',
      );
    }

    const skills = await this.savePostSkills(postId, skillIds);

    try {
      const mediaUrl = await this.uploadImageToCloudinary(
        file.buffer,
        postId,
      );

      const media = await this.savePostMedia(
        postId,
        mediaUrl,
        'IMAGE',
      );

      // Queue a background job after the post and media are saved.

      await this.enqueuePostJob(postId, userId);
      await this.enqueueModerationJob(postId, userId);

      // Notify connected clients about the new post.
      this.postsGateway.emitPostCreated({
        post,
        media,
      });

      await this.notificationsService.notifyAcceptedConnectionsAboutPost(
        userId,
        postId,
      );

      return {
        success: true,
        message: 'Post created successfully with image',
        post,
        media,
        skills,
      };

    } catch (error) {
      console.error('Create post with image failed:', error);

      throw new InternalServerErrorException(
        'Post was created, but image upload, media saving or job queuing failed',
      );
    }
  }

  // =====================================
  // CREATE POST WITH VIDEO
  // =====================================


  async createPostWithVideo(
    userId: number,
    caption: string,
    file: UploadedMediaFile | undefined,
    skillIds: number[] = [],
    seriesId?: number,
  ) {
    const totalStartTime = Date.now();

    console.log('\n========== VIDEO POST START ==========');
    console.log('[VIDEO POST] Request details:', {
      userId,
      fileSizeMB: file?.buffer
        ? Number((file.buffer.length / (1024 * 1024)).toFixed(2))
        : 0,
      mimeType: file?.mimetype,
      skillCount: skillIds.length,
      startedAt: new Date().toISOString(),
    });

    const validationStartTime = Date.now();

    this.validateVideo(file);

    console.log('[VIDEO POST] Video validation completed:', {
      durationMs: Date.now() - validationStartTime,
    });

    const postCreateStartTime = Date.now();

    const post = await this.prisma.client.orm.public.Post.create({
      userId,
      postType: 'VIDEO',
      postKind: 'GENERAL',
      caption: caption?.trim() || null,
      visibility: 'PUBLIC',
      status: 'PUBLISHED',
      moderation_status: 'PENDING',
      publishedAt: Temporal.Now.instant(),
      seriesId: seriesId ?? null,
    });

    console.log('[VIDEO POST] Post database create completed:', {
      durationMs: Date.now() - postCreateStartTime,
    });

    const postId = Number(post.id);

    if (!Number.isInteger(postId) || postId <= 0) {
      throw new InternalServerErrorException(
        'Invalid post ID returned from database',
      );
    }

    console.log('[VIDEO POST] Post created:', { postId });

    const skillsStartTime = Date.now();

    const skills = await this.savePostSkills(postId, skillIds);

    console.log('[VIDEO POST] Save post skills completed:', {
      postId,
      durationMs: Date.now() - skillsStartTime,
    });

    try {
      const cloudinaryStartTime = Date.now();

      const mediaUrl = await this.uploadVideoToCloudinary(
        file.buffer,
        postId,
      );

      console.log('[VIDEO POST] Cloudinary upload completed:', {
        postId,
        durationMs: Date.now() - cloudinaryStartTime,
        durationSeconds: (
          (Date.now() - cloudinaryStartTime) / 1000
        ).toFixed(2),
      });

      const mediaSaveStartTime = Date.now();

      const media = await this.savePostMedia(
        postId,
        mediaUrl,
        'VIDEO',
      );

      console.log('[VIDEO POST] Save PostMedia completed:', {
        postId,
        durationMs: Date.now() - mediaSaveStartTime,
      });

      const postQueueStartTime = Date.now();

      await this.enqueuePostJob(postId, userId);

      console.log('[VIDEO POST] Post queue completed:', {
        postId,
        durationMs: Date.now() - postQueueStartTime,
      });

      const moderationQueueStartTime = Date.now();

      await this.enqueueVideoModerationJob(postId, userId);

      console.log('[VIDEO POST] Video moderation queue completed:', {
        postId,
        durationMs: Date.now() - moderationQueueStartTime,
      });

      const socketStartTime = Date.now();

      // Notify connected clients about the new video post.
      this.postsGateway.emitPostCreated({
        post,
        media,
      });

      console.log('[VIDEO POST] Socket event completed:', {
        postId,
        durationMs: Date.now() - socketStartTime,
      });

      const notificationStartTime = Date.now();

      await this.notificationsService.notifyAcceptedConnectionsAboutPost(
        userId,
        postId,
      );

      console.log('[VIDEO POST] Notifications completed:', {
        postId,
        durationMs: Date.now() - notificationStartTime,
      });

      console.log('[VIDEO POST] TOTAL SERVICE TIME:', {
        postId,
        durationMs: Date.now() - totalStartTime,
        durationSeconds: (
          (Date.now() - totalStartTime) / 1000
        ).toFixed(2),
      });

      console.log('========== VIDEO POST COMPLETED ==========\n');

      return {
        success: true,
        message: 'Post created successfully with video',
        post,
        media,
        skills,
      };

    } catch (error) {
      console.error('Create post with video failed:', {
        postId,
        durationMs: Date.now() - totalStartTime,
        error,
      });

      console.log('========== VIDEO POST FAILED ==========\n');

      throw new InternalServerErrorException(
        'Post was created, but video upload, media saving or job queuing failed',
      );
    }
  }


  // =====================================
  // UPLOAD IMAGE TO AN EXISTING POST
  // =====================================

  async uploadPostImage(
    postId: number,
    userId: number,
    file: UploadedMediaFile | undefined,
  ) {
    this.validateImage(file);

    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        userId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException(
        'Post not found or you do not have permission to upload images to it',
      );
    }

    let mediaUrl: string;

    try {
      mediaUrl = await this.uploadImageToCloudinary(
        file.buffer,
        postId,
      );
    } catch (error) {
      console.error('Post image Cloudinary upload failed:', error);

      throw new InternalServerErrorException(
        'Failed to upload image to Cloudinary',
      );
    }

    try {
      const media = await this.savePostMedia(
        postId,
        mediaUrl,
        'IMAGE',
      );

      await this.enqueuePostJob(postId, userId);

      return {
        success: true,
        message: 'Post image uploaded successfully',
        media,
      };
    } catch (error) {
      console.error(
        'Failed to save post image details or queue job:',
        error,
      );

      throw new InternalServerErrorException(
        'Image uploaded, but saving media details or queuing the job failed',
      );
    }
  }

  // =====================================
  // VALIDATE DOCUMENT
  // =====================================

  private validateDocument(
    file:
      | {
        buffer: Buffer;
        mimetype: string;
        size: number;
        originalname?: string;
      }
      | undefined,
  ): asserts file is {
    buffer: Buffer;
    mimetype: string;
    size: number;
    originalname?: string;
  } {
    if (!file?.buffer || file.size <= 0) {
      throw new BadRequestException('Please select a document');
    }

    const allowedExtensions = [
      '.pdf',
      '.doc',
      '.docx',
      '.txt',
      '.csv',
      '.xls',
      '.xlsx',
      '.ppt',
      '.pptx',
    ];

    const filename = file.originalname ?? '';
    const extension = filename
      .slice(filename.lastIndexOf('.'))
      .toLowerCase();

    if (!allowedExtensions.includes(extension)) {
      throw new BadRequestException(
        'Allowed document formats: PDF, DOC, DOCX, TXT, CSV, XLS, XLSX, PPT and PPTX',
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException(
        'Document size must not exceed 10 MB',
      );
    }
  }

  private validateMixedMediaFile(
    file: UploadedMediaFile,
  ): 'IMAGE' | 'VIDEO' | 'DOCUMENT' {

    if (file.mimetype.startsWith('image/')) {
      this.validateImage(file);
      return 'IMAGE';
    }

    if (file.mimetype.startsWith('video/')) {
      this.validateVideo(file);
      return 'VIDEO';
    }

    const filename = file.originalname ?? '';
    const extension = filename
      .slice(filename.lastIndexOf('.'))
      .toLowerCase();

    const documentExtensions = [
      '.pdf',
      '.doc',
      '.docx',
      '.txt',
      '.csv',
      '.xls',
      '.xlsx',
      '.ppt',
      '.pptx',
    ];

    if (documentExtensions.includes(extension)) {
      this.validateDocument(file);
      return 'DOCUMENT';
    }

    throw new BadRequestException(
      'Unsupported media format. Please upload a valid image, video or document.',
    );
  }

  // =====================================
  // UPLOAD DOCUMENT TO CLOUDINARY
  // =====================================

  private async uploadDocumentToCloudinary(
    buffer: Buffer,
    postId: number,
    originalname: string,
  ): Promise<string> {
    const safeFilename = originalname
      .replace(/[\/\\]/g, '_')
      .replace(/[^a-zA-Z0-9._-]/g, '_');

    const extensionMatch = safeFilename.match(/\.[^.]+$/);
    const extension = extensionMatch?.[0] ?? '';
    const filenameWithoutExtension = extension
      ? safeFilename.slice(0, -extension.length)
      : safeFilename;

    const publicId = `${Date.now()}_${filenameWithoutExtension}${extension}`;

    return new Promise<string>((resolve, reject) => {
      const stream = this.cloudinaryClient.uploader.upload_stream(
        {
          folder: `evolv/posts/documents/post_${postId}`,
          resource_type: 'raw',
          public_id: publicId,
          filename: safeFilename,
          use_filename: false,
          unique_filename: false,
        },
        (error, result) => {
          if (error) {
            reject(error);
            return;
          }

          if (!result?.secure_url) {
            reject(new Error('Cloudinary returned no document URL'));
            return;
          }

          console.log('Uploaded document:', {
            publicId: result.public_id,
            format: result.format,
            bytes: result.bytes,
            url: result.secure_url,
          });

          resolve(result.secure_url);
        },
      );

      stream.end(buffer);
    });
  }


  private async uploadMixedMediaToCloudinary(
    file: UploadedMediaFile,
    postId: number,
    mediaType: 'IMAGE' | 'VIDEO' | 'DOCUMENT',
  ): Promise<string> {

    const startTime = Date.now();

    console.log('[MIXED MEDIA CLOUDINARY] Upload started:', {
      postId,
      mediaType,
      fileSizeMB: Number(
        (file.size / (1024 * 1024)).toFixed(2),
      ),
      mimeType: file.mimetype,
      originalName: file.originalname,
      startedAt: new Date().toISOString(),
    });

    try {
      let mediaUrl: string;

      switch (mediaType) {
        case 'IMAGE':
          mediaUrl = await this.uploadImageToCloudinary(
            file.buffer,
            postId,
          );
          break;

        case 'VIDEO':
          mediaUrl = await this.uploadVideoToCloudinary(
            file.buffer,
            postId,
          );
          break;

        case 'DOCUMENT':
          mediaUrl = await this.uploadDocumentToCloudinary(
            file.buffer,
            postId,
            file.originalname ?? 'document.pdf',
          );
          break;

        default:
          throw new BadRequestException(
            'Unsupported media type',
          );
      }

      console.log('[MIXED MEDIA CLOUDINARY] Upload completed:', {
        postId,
        mediaType,
        durationMs: Date.now() - startTime,
        durationSeconds: (
          (Date.now() - startTime) / 1000
        ).toFixed(2),
      });

      return mediaUrl;

    } catch (error) {
      console.error('[MIXED MEDIA CLOUDINARY] Upload failed:', {
        postId,
        mediaType,
        durationMs: Date.now() - startTime,
        error,
      });

      throw error;
    }
  }


  // =====================================
  // CREATE POST WITH DOCUMENT
  // =====================================

  async createPostWithDocument(
    userId: number,
    caption: string,
    file: {
      buffer: Buffer;
      mimetype: string;
      size: number;
      originalname?: string;
    } | undefined,
    skillIds: number[] = [],
  ) {
    this.validateDocument(file);

    const originalname = file.originalname ?? 'document.pdf';

    const post = await this.prisma.client.orm.public.Post.create({
      userId,
      postType: 'TEXT',
      postKind: 'GENERAL',
      caption: caption?.trim() || originalname,
      visibility: 'PUBLIC',
      status: 'PUBLISHED',
      moderation_status: 'PENDING',
      publishedAt: Temporal.Now.instant(),
    });

    const postId = Number(post.id);

    if (!Number.isInteger(postId) || postId <= 0) {
      throw new InternalServerErrorException(
        'Invalid post ID returned from database',
      );
    }

    const skills = await this.savePostSkills(postId, skillIds);

    try {
      const mediaUrl = await this.uploadDocumentToCloudinary(
        file.buffer,
        postId,
        originalname,
      );

      const media = await this.prisma.client.orm.public.PostMedia.create({
        postId,
        mediaType: 'DOCUMENT',
        mediaUrl,
        position: 0,
        altText: originalname,
        metadata: {
          originalName: originalname,
          mimeType: file.mimetype,
          fileSize: file.size,
        },
      });


      await this.enqueuePostJob(postId, userId);
      await this.enqueueModerationJob(postId, userId);

      // Notify connected clients about the new document post.
      this.postsGateway.emitPostCreated({
        post,
        media,
      });

      await this.notificationsService.notifyAcceptedConnectionsAboutPost(
        userId,
        postId,
      );

      return {
        success: true,
        message: 'Document post created successfully',
        post,
        media,
        skills,
      };

    } catch (error) {
      console.error('Create post with document failed:', error);

      throw new InternalServerErrorException(
        'Post was created, but document upload, media saving or job queuing failed',
      );
    }
  }


  // =====================================
  // CREATE POST WITH MULTIPLE MEDIA
  // =====================================


  // =====================================
  // CREATE POST WITH MULTIPLE MEDIA
  // =====================================

  async createPostWithMultipleMedia(
    userId: number,
    caption: string,
    files: UploadedMediaFile[],
    skillIds: number[] = [],
  ) {
    const totalStartTime = Date.now();

    console.log('\n========== MULTIPLE MEDIA POST START ==========');

    console.log('[MULTIPLE MEDIA POST] Request details:', {
      userId,
      totalFiles: Array.isArray(files) ? files.length : 0,
      startedAt: new Date().toISOString(),
    });

    // 1. Validate files array
    const validationStartTime = Date.now();

    if (!Array.isArray(files) || files.length === 0) {
      throw new BadRequestException(
        'Please select at least one image, video or document',
      );
    }

    // 2. Validate every file and identify its media type
    const validatedFiles = files.map((file) => {
      const mediaType = this.validateMixedMediaFile(file);

      return {
        file,
        mediaType,
      };
    });

    console.log('[MULTIPLE MEDIA POST] File validation completed:', {
      durationMs: Date.now() - validationStartTime,
      totalFiles: validatedFiles.length,
      totalSizeMB: Number(
        (
          validatedFiles.reduce(
            (total, item) => total + item.file.size,
            0,
          ) / (1024 * 1024)
        ).toFixed(2),
      ),
      files: validatedFiles.map((item, index) => ({
        sequence: index + 1,
        mediaType: item.mediaType,
        fileSizeMB: Number(
          (item.file.size / (1024 * 1024)).toFixed(2),
        ),
        mimeType: item.file.mimetype,
        originalName: item.file.originalname,
      })),
    });

    // 3. Create post
    const postCreateStartTime = Date.now();

    const post = await this.prisma.client.orm.public.Post.create({
      userId,
      postType: 'MIXED',
      postKind: 'GENERAL',
      caption: caption?.trim() || null,
      visibility: 'PUBLIC',
      status: 'PUBLISHED',
      moderation_status: 'PENDING',
      publishedAt: Temporal.Now.instant(),
    });

    console.log('[MULTIPLE MEDIA POST] Post database create completed:', {
      durationMs: Date.now() - postCreateStartTime,
    });

    const postId = Number(post.id);

    if (!Number.isInteger(postId) || postId <= 0) {
      throw new InternalServerErrorException(
        'Invalid post ID returned from database',
      );
    }

    console.log('[MULTIPLE MEDIA POST] Post created:', { postId });

    // 4. Save post skills
    const skillsStartTime = Date.now();

    const skills = await this.savePostSkills(
      postId,
      skillIds,
    );

    console.log('[MULTIPLE MEDIA POST] Save post skills completed:', {
      postId,
      durationMs: Date.now() - skillsStartTime,
    });

    try {
      // 5. Upload all media and save their details
      const mediaRecords = [];

      for (let index = 0; index < validatedFiles.length; index++) {
        const { file, mediaType } = validatedFiles[index];

        console.log('[MULTIPLE MEDIA POST] Individual file processing started:', {
          postId,
          sequence: index + 1,
          mediaType,
          fileSizeMB: Number(
            (file.size / (1024 * 1024)).toFixed(2),
          ),
        });

        // Upload image / video / document to Cloudinary
        const uploadStartTime = Date.now();

        const mediaUrl = await this.uploadMixedMediaToCloudinary(
          file,
          postId,
          mediaType,
        );

        console.log('[MULTIPLE MEDIA POST] Individual Cloudinary upload completed:', {
          postId,
          sequence: index + 1,
          mediaType,
          durationMs: Date.now() - uploadStartTime,
          durationSeconds: (
            (Date.now() - uploadStartTime) / 1000
          ).toFixed(2),
        });

        // Save media details with sequence order
        const mediaSaveStartTime = Date.now();

        const media = await this.saveMixedPostMedia(
          postId,
          mediaUrl,
          mediaType,
          index + 1,
          file,
        );

        console.log('[MULTIPLE MEDIA POST] Individual media database save completed:', {
          postId,
          sequence: index + 1,
          mediaType,
          durationMs: Date.now() - mediaSaveStartTime,
        });

        mediaRecords.push(media);
      }

      // 6. Queue background post job
      const postQueueStartTime = Date.now();

      await this.enqueuePostJob(postId, userId);

      console.log('[MULTIPLE MEDIA POST] Post queue completed:', {
        postId,
        durationMs: Date.now() - postQueueStartTime,
      });

      // 7. Keep existing moderation enqueue logic unchanged
      const moderationQueueStartTime = Date.now();

      await this.enqueueModerationJob(postId, userId);

      console.log('[MULTIPLE MEDIA POST] Moderation queue completed:', {
        postId,
        durationMs: Date.now() - moderationQueueStartTime,
      });

      // 8. Notify connected clients about the new post
      const socketStartTime = Date.now();

      this.postsGateway.emitPostCreated({
        post,
        media: mediaRecords,
      });

      console.log('[MULTIPLE MEDIA POST] Socket event completed:', {
        postId,
        durationMs: Date.now() - socketStartTime,
      });

      // 9. Notify accepted connections
      const notificationStartTime = Date.now();

      await this.notificationsService.notifyAcceptedConnectionsAboutPost(
        userId,
        postId,
      );

      console.log('[MULTIPLE MEDIA POST] Notifications completed:', {
        postId,
        durationMs: Date.now() - notificationStartTime,
      });

      console.log('[MULTIPLE MEDIA POST] TOTAL SERVICE TIME:', {
        postId,
        totalFiles: validatedFiles.length,
        durationMs: Date.now() - totalStartTime,
        durationSeconds: (
          (Date.now() - totalStartTime) / 1000
        ).toFixed(2),
      });

      console.log('========== MULTIPLE MEDIA POST COMPLETED ==========\n');

      // 10. Return response
      return {
        success: true,
        message: 'Post created successfully with multiple media',
        post,
        media: mediaRecords,
        skills,
      };

    } catch (error) {
      console.error(
        'Create post with multiple media failed:',
        {
          postId,
          durationMs: Date.now() - totalStartTime,
          error,
        },
      );

      console.log('========== MULTIPLE MEDIA POST FAILED ==========\n');

      throw new InternalServerErrorException(
        'Post was created, but media upload, saving or job queuing failed',
      );
    }
  }


  private async getPersonalizedFeedSkillIds(
    userId: number,
  ): Promise<{
    skillIds: number[];
    feedMode: 'INITIAL' | 'EXPANDED';
    highlightedSkill: string | null;

    blockedPostIds: number[];

    skillDistribution: {
      skillId: number;
      skillName: string;
      categoryId: number;
      points: number;
      percentage: number;
      postQuota: number;
      categorySkillIds: number[];
    }[];
  }> {
    // 1. Count unique explorations
    const explorations =
      await this.prisma.client.orm.public.UserPostExploration
        .where({ userId })
        .all();

    // =====================================
    // 48 HOURS EXPLORED POST BLOCK
    // =====================================

    const now = Date.now();

    const fortyEightHoursInMs =
      48 * 60 * 60 * 1000;

    const blockedPostIds = [
      ...new Set(
        explorations
          .filter((item: any) => {
            const lastExploredAt =
              Number(item.lastExploredAt.epochMilliseconds);

            return (
              now - lastExploredAt < fortyEightHoursInMs &&
              now >= lastExploredAt
            );
          })
          .map((item: any) => Number(item.postId)),
      ),
    ];

    const uniqueExploredPosts = new Set(
      explorations.map((item: any) => Number(item.postId)),
    );

    // 2. Get onboarding skills
    // const userSkills =
    //   await this.prisma.client.orm.public.UserSkill
    //     .where({
    //       userId,
    //       relationshipType: {
    //         in: ['CAN_DO', 'LEARNING', 'WANT_TO_IMPROVE'],
    //       },
    //     })
    //     .all();
    const userSkills =
      await this.prisma.client.orm.public.UserSkill
        .where({
          userId: Number(userId),
        })
        .all();

    console.log('[FEED DEBUG] User ID:', userId);
    console.log('[FEED DEBUG] Raw UserSkills:', userSkills);

    // 3. Get active skills
    const activeSkills =
      await this.prisma.client.orm.public.Skill
        .where({ isActive: true })
        .all();

    const activeSkillIds = new Set(
      activeSkills.map((skill: any) => Number(skill.id)),
    );
    // console.log("Active Skills:", activeSkillIds);

    // 4. Keep active onboarding skills
    const onboardingSkillIds = [
      ...new Set(
        userSkills
          .map((item: any) => Number(item.skillId))
        // .filter((id: number) => activeSkillIds.has(id)),
      ),
    ];

    console.log('[FEED CONFIG] User ID:', userId);
    console.log('[FEED CONFIG] Explored Posts:', uniqueExploredPosts.size);
    console.log('[FEED CONFIG] Onboarding Skills:', onboardingSkillIds);
    // console.log("[FEED DEBUG] Raw UserSkills:", userSkills)

    // 5. Before 10 unique explorations: INITIAL feed
    if (uniqueExploredPosts.size < 10) {
      return {
        skillIds: onboardingSkillIds,
        feedMode: 'INITIAL',
        highlightedSkill: null,
        blockedPostIds,
        skillDistribution: [],
      };
    }

    // 6. Get skill points
    const skillPoints =
      await this.prisma.client.orm.public.UserSkillPoint
        .where({ userId })
        .all();

    const pointMap = new Map<number, number>();

    for (const item of skillPoints) {
      const skillId = Number(item.skillId);

      if (onboardingSkillIds.includes(skillId)) {
        pointMap.set(skillId, Number(item.points));
      }
    }

    const skillPointData = onboardingSkillIds.map((skillId) => {
      const skill = activeSkills.find(
        (item: any) => Number(item.id) === skillId,
      );

      return {
        skillId,
        skillName: String(skill?.name ?? ''),
        categoryId: Number(skill?.categoryId),
        points: pointMap.get(skillId) ?? 0,
      };
    });

    const totalPoints = skillPointData.reduce(
      (total, item) => total + item.points,
      0,
    );

    // 7. If no points, use INITIAL feed
    if (totalPoints <= 0) {
      return {
        skillIds: onboardingSkillIds,
        feedMode: 'INITIAL',
        highlightedSkill: null,
        blockedPostIds,
        skillDistribution: [],
      };
    }

    // 8. Calculate percentage
    const distribution = skillPointData
      .map((item) => ({
        ...item,
        percentage: (item.points / totalPoints) * 100,
      }))
      .sort((a, b) => {
        const difference = b.points - a.points;

        return difference !== 0
          ? difference
          : a.skillId - b.skillId;
      });

    // 9. Calculate quota out of 10 using largest remainder
    const quotaData = distribution.map((item) => {
      const exactQuota = (item.percentage / 100) * 10;

      return {
        ...item,
        postQuota: Math.floor(exactQuota),
        remainder: exactQuota - Math.floor(exactQuota),
      };
    });

    let remainingPosts =
      10 -
      quotaData.reduce(
        (total, item) => total + item.postQuota,
        0,
      );

    const remainderOrder = [...quotaData].sort((a, b) => {
      const difference = b.remainder - a.remainder;

      return difference !== 0
        ? difference
        : b.points - a.points;
    });

    for (let i = 0; i < remainingPosts; i++) {
      const selected = remainderOrder[i];

      if (selected) {
        selected.postQuota += 1;
      }
    }

    // 10. Prepare category skill IDs
    const skillDistribution = quotaData.map((item) => {
      const categorySkillIds = activeSkills
        .filter(
          (skill: any) =>
            Number(skill.categoryId) === item.categoryId,
        )
        .map((skill: any) => Number(skill.id));

      return {
        skillId: item.skillId,
        skillName: item.skillName,
        categoryId: item.categoryId,
        points: item.points,
        percentage: Number(item.percentage.toFixed(2)),
        postQuota: item.postQuota,
        categorySkillIds: [
          ...new Set([
            item.skillId,
            ...categorySkillIds,
          ]),
        ],
      };
    });

    // 11. All skill and category IDs
    const allSkillIds = [
      ...new Set(
        skillDistribution.flatMap(
          (item) => item.categorySkillIds,
        ),
      ),
    ];

    return {
      skillIds: allSkillIds,
      feedMode: 'EXPANDED',
      highlightedSkill:
        skillDistribution[0]?.skillName ?? null,
      blockedPostIds,
      skillDistribution,
    };
  }

  async getFeed(userId: number, cursor?: string) {
    userId = Number(userId);

    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('Invalid user ID');
    }

    const offset = cursor === undefined ? 0 : Number(cursor);

    if (
      !Number.isInteger(offset) ||
      offset < 0
    ) {
      throw new BadRequestException('Invalid feed cursor');
    }

    const pageSize = 10;

    console.log('========== FEED REQUEST START ==========');
    console.log('[FEED] Logged-in User ID:', userId);

    // =====================================
    // 1. PERSONALIZED FEED CONFIGURATION
    // =====================================

    const personalizedFeed =
      await this.getPersonalizedFeedSkillIds(userId);

    console.log('[FEED] Mode:', personalizedFeed.feedMode);
    console.log('[FEED] Matching Skill IDs:', personalizedFeed.skillIds);

    const personalizedPostIds: number[] = [];

    if (personalizedFeed.skillIds.length > 0) {
      const matchingPostSkills =
        await this.prisma.client.orm.public.PostSkill
          .where((item: any) =>
            item.skillId.in(personalizedFeed.skillIds),
          )
          .all();

      personalizedPostIds.push(
        ...new Set(
          matchingPostSkills.map(
            (item: any) => Number(item.postId),
          ),
        ),
      );
    }

    console.log('[FEED] Matching Post IDs:', personalizedPostIds);

    // =====================================
    // 2. CONNECTIONS
    // =====================================

    const connections =
      await this.prisma.client.orm.public.Connection
        .where((connection) =>
          connection.status.eq('ACCEPTED'),
        )
        .all();

    const connectedUserIds = connections
      .filter(
        (connection) =>
          Number(connection.requesterId) === userId ||
          Number(connection.receiverId) === userId,
      )
      .map((connection) =>
        Number(connection.requesterId) === userId
          ? Number(connection.receiverId)
          : Number(connection.requesterId),
      );

    console.log('[FEED] Connected User IDs:', connectedUserIds);


    // =====================================
    // 3. FETCH POSTS
    // =====================================

    const allPosts =
      await this.prisma.client.orm.public.Post
        .where((p) => p.status.eq('PUBLISHED'))
        .where((p) => p.deletedAt.isNull())
        .where((p) => p.publishedAt.isNotNull())
        .orderBy([
          (p) => p.createdAt.desc(),
          (p) => p.id.desc(),
        ])
        .all();

    console.log(
      '[FEED] Fetched Posts:',
      allPosts.map((post) => ({
        id: Number(post.id),
        userId: Number(post.userId),
        status: post.status,
        moderation: post.moderation_status,
        visibility: post.visibility,
      })),
    );


    // =====================================
    // 4. MODERATION AND VISIBILITY FILTER
    // =====================================

    let visiblePosts = allPosts.filter((post) => {
      // Owner can see own posts
      if (Number(post.userId) === userId) {
        return true;
      }

      // Other users can only see approved posts
      if (post.moderation_status !== 'APPROVED') {
        return false;
      }

      if (post.visibility === 'PUBLIC') {
        return true;
      }

      if (post.visibility === 'CONNECTIONS') {
        return connectedUserIds.includes(Number(post.userId));
      }

      return false;
    });

    const blockedPostIdSet = new Set(
      personalizedFeed.blockedPostIds.map(Number),
    );

    visiblePosts = visiblePosts.filter(
      (post) => !blockedPostIdSet.has(Number(post.id)),
    );

    console.log(
      '[FEED] 48-Hour Blocked Post IDs:',
      personalizedFeed.blockedPostIds,
    );

    console.log(
      '[FEED] Visible Post IDs:',
      visiblePosts.map((post) => Number(post.id)),
    );


    // =====================================
    // SERIES GROUPING
    // ONE REPRESENTATIVE POST PER SERIES
    // =====================================

    const seriesPostsByRepresentative = new Map<
      number,
      typeof visiblePosts
    >();

    const processedSeriesIds = new Set<number>();

    const representativePosts: typeof visiblePosts = [];

    for (const post of visiblePosts) {
      // Normal post: keep it as it is
      if (post.seriesId === null || post.seriesId === undefined) {
        representativePosts.push(post);
        continue;
      }

      const seriesId = Number(post.seriesId);

      // Already processed this Series
      if (processedSeriesIds.has(seriesId)) {
        continue;
      }

      processedSeriesIds.add(seriesId);

      // Get eligible posts of this Series
      const seriesPosts = visiblePosts
        .filter(
          (item) => Number(item.seriesId) === seriesId,
        )
        .sort((a, b) => {
          const timeDifference =
            Number((a.createdAt as Temporal.Instant).epochMilliseconds) -
            Number((b.createdAt as Temporal.Instant).epochMilliseconds);

          return timeDifference !== 0
            ? timeDifference
            : Number(a.id) - Number(b.id);
        });

      if (seriesPosts.length === 0) {
        continue;
      }

      // Oldest eligible post becomes representative
      const representativePost = seriesPosts[0];

      representativePosts.push(representativePost);

      // Keep all eligible posts for this representative
      seriesPostsByRepresentative.set(
        Number(representativePost.id),
        seriesPosts,
      );
    }

    // Replace individual posts with representative posts
    visiblePosts = representativePosts;

    console.log(
      '[SERIES] Representative Posts:',
      visiblePosts.map((post) => ({
        postId: Number(post.id),
        seriesId: post.seriesId,
        seriesPostIds:
          post.seriesId !== null
            ? seriesPostsByRepresentative
              .get(Number(post.id))
              ?.map((item) => Number(item.id))
            : [],
      })),
    );

    // =====================================
    // RANDOM SHUFFLE HELPER
    // =====================================

    const shufflePosts = <T>(posts: T[]): T[] => {
      const shuffled = [...posts];

      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [shuffled[i], shuffled[j]] = [
          shuffled[j],
          shuffled[i],
        ];
      }

      return shuffled;
    };



    // =====================================
    // 5. INITIAL OR EXPANDED FEED
    // =====================================

    let orderedPosts: typeof visiblePosts = [];

    if (personalizedFeed.feedMode === 'INITIAL') {

      console.log('========== INITIAL FEED START ==========');

      const matchingPostIdSet = new Set(
        personalizedPostIds.map(Number),
      );

      const skillMatchedPosts = visiblePosts.filter((post) => {
        const representativePostId = Number(post.id);

        // Get all eligible posts of this Series
        const seriesMembers =
          seriesPostsByRepresentative.get(representativePostId) ?? [post];

        // Series matches if any member has a matching skill
        return seriesMembers.some((memberPost) =>
          matchingPostIdSet.has(Number(memberPost.id)),
        );
      });

      const allPostIds = [
        ...new Set(
          visiblePosts.flatMap((post) => {
            const seriesMembers =
              seriesPostsByRepresentative.get(Number(post.id)) ?? [post];

            return seriesMembers.map((member) => Number(member.id));
          }),
        ),
      ];

      const allReactions =
        allPostIds.length > 0
          ? await this.prisma.client.orm.public.PostReaction
            .where((item: any) =>
              item.postId.in(allPostIds),
            )
            .all()
          : [];

      const engagementScores = visiblePosts.map((post) => {

        const seriesMembers =
          seriesPostsByRepresentative.get(Number(post.id)) ?? [post];

        const seriesMemberIds = new Set(
          seriesMembers.map((item) => Number(item.id)),
        );

        const appreciateCount = allReactions.filter(
          (reaction: any) =>
            seriesMemberIds.has(Number(reaction.postId)) &&
            reaction.reactionType === 'APPRECIATE',
        ).length;

        const helpfulCount = allReactions.filter(
          (reaction: any) =>
            seriesMemberIds.has(Number(reaction.postId)) &&
            reaction.reactionType === 'HELPFUL',
        ).length;

        return {
          post,
          appreciateCount,
          helpfulCount,
          score: appreciateCount + helpfulCount,
        };
      });

      const usedPostIds = new Set<number>();

      const finalFeed: typeof visiblePosts = [];

      let batchIndex = 0;

      while (true) {

        const skillBatch: typeof visiblePosts = [];
        const engagementBatch: typeof visiblePosts = [];

        // =====================================
        // 1. SELECT 6 SKILL POSTS
        // =====================================

        const remainingSkillPosts = skillMatchedPosts.filter(
          (post) =>
            !usedPostIds.has(Number(post.id)),
        );

        // Randomly shuffle skill posts
        const shuffledSkillPosts = shufflePosts(remainingSkillPosts);

        // Select 6 random skill posts
        const selectedSkillPosts = shuffledSkillPosts.slice(0, 6);

        for (const post of selectedSkillPosts) {
          usedPostIds.add(Number(post.id));
          skillBatch.push(post);
        }


        // =====================================
        // 2. GET ALL REMAINING ENGAGEMENT POSTS
        // =====================================

        const remainingEngagementPosts = engagementScores.filter(
          (item) =>
            !usedPostIds.has(Number(item.post.id)),
        );

        // =====================================
        // 3. RANDOMLY SELECT 4 POSTS
        // 0 REACTION POSTS ALSO INCLUDED
        // =====================================

        const randomlySelectedEngagementPosts = shufflePosts(
          remainingEngagementPosts,
        ).slice(0, 4);

        // =====================================
        // 4. SORT SELECTED POSTS BY REACTION SCORE
        // HIGH REACTIONS FIRST, ZERO LAST
        // =====================================

        const selectedEngagementPosts =
          randomlySelectedEngagementPosts.sort(
            (a, b) => b.score - a.score,
          );

        // =====================================
        // 5. ADD 4 ENGAGEMENT POSTS
        // =====================================

        for (const item of selectedEngagementPosts) {
          const postId = Number(item.post.id);

          if (!usedPostIds.has(postId)) {
            usedPostIds.add(postId);
            engagementBatch.push(item.post);
          }
        }


        // =====================================
        // 5. FINAL BATCH
        // NO FALLBACK
        // =====================================

        const currentBatch = [
          ...skillBatch,
          ...engagementBatch,
        ];

        if (currentBatch.length === 0) {
          break;
        }

        finalFeed.push(...currentBatch);

        console.log(
          `[INITIAL] Batch ${batchIndex + 1}:`,
          {
            skillPosts: skillBatch.map((p) => Number(p.id)),
            engagementPosts: engagementBatch.map((p) => Number(p.id)),
            totalPosts: currentBatch.length,
          },
        );

        batchIndex++;
      }

      orderedPosts = finalFeed;

      console.log(
        '[INITIAL] Final Ordered Post IDs:',
        orderedPosts.map((post) => Number(post.id)),
      );

      console.log('========== INITIAL FEED END ==========');

    } else {


      console.log('========== EXPANDED FEED START ==========');
      console.log('[EXPANDED] Applying 6 Skill + 4 Engagement Algorithm');

      // =====================================
      // A. FETCH POST SKILLS
      // =====================================

      // =====================================
      // A. FETCH ALL SERIES MEMBER POST SKILLS
      // =====================================

      const expandedPostIds = [
        ...new Set([
          ...visiblePosts.map((post) => Number(post.id)),

          ...Array.from(seriesPostsByRepresentative.values())
            .flatMap((seriesPosts) =>
              seriesPosts.map((post) => Number(post.id)),
            ),
        ]),
      ];

      const postSkills =
        expandedPostIds.length > 0
          ? await this.prisma.client.orm.public.PostSkill
            .where((item: any) =>
              item.postId.in(expandedPostIds),
            )
            .all()
          : [];

      // =====================================
      // B. CREATE SKILL BUCKETS
      // =====================================

      const buckets = personalizedFeed.skillDistribution.map(
        (distribution) => {

          const categorySkillIds = new Set(
            distribution.categorySkillIds.map(Number),
          );

          const bucketPosts = visiblePosts.filter((post) => {
            const seriesMembers =
              seriesPostsByRepresentative.get(Number(post.id)) ?? [post];

            return seriesMembers.some((memberPost) => {
              return postSkills.some(
                (item: any) =>
                  Number(item.postId) === Number(memberPost.id) &&
                  categorySkillIds.has(Number(item.skillId)),
              );
            });
          });

          return {
            skillId: distribution.skillId,
            skillName: distribution.skillName,
            points: distribution.points,
            percentage: distribution.percentage,
            posts: shufflePosts(bucketPosts),
          };
        },
      );

      // =====================================
      // C. CALCULATE SKILL QUOTA OUT OF 6
      // =====================================

      const skillQuotaData = buckets.map((bucket) => {
        const exactQuota =
          (bucket.percentage / 100) * 6;

        return {
          ...bucket,
          postQuota: Math.floor(exactQuota),
          remainder: exactQuota - Math.floor(exactQuota),
        };
      });

      const remainingSkillSlots =
        6 -
        skillQuotaData.reduce(
          (total, item) => total + item.postQuota,
          0,
        );

      const remainderOrder = [...skillQuotaData].sort(
        (a, b) => {
          const difference = b.remainder - a.remainder;

          return difference !== 0
            ? difference
            : b.points - a.points;
        },
      );

      for (let i = 0; i < remainingSkillSlots; i++) {
        const selected = remainderOrder[i];

        if (selected) {
          selected.postQuota += 1;
        }
      }

      console.log(
        '[EXPANDED] Skill Quotas Out Of 6:',
        skillQuotaData.map((item) => ({
          skill: item.skillName,
          points: item.points,
          percentage: item.percentage,
          quota: item.postQuota,
        })),
      );

      // =====================================
      // D. TRACK USED POSTS
      // =====================================

      const usedPostIds = new Set<number>();

      const postIndexes = skillQuotaData.map(() => 0);

      // =====================================
      // E. STABLE RANDOM RANK
      // =====================================

      // const stableRank = (
      //   postId: number,
      //   batchIndex: number,
      // ): number => {
      //   const value = `${userId}:${batchIndex}:${postId}`;

      //   let hash = 2166136261;

      //   for (let i = 0; i < value.length; i++) {
      //     hash ^= value.charCodeAt(i);
      //     hash = Math.imul(hash, 16777619);
      //   }

      //   return hash >>> 0;
      // };

      // =====================================
      // F. GET NEXT SKILL POST
      // =====================================

      const getNextSkillPost = (
        bucketIndex: number,
      ): (typeof visiblePosts)[number] | null => {

        const bucket = skillQuotaData[bucketIndex];

        while (
          postIndexes[bucketIndex] < bucket.posts.length
        ) {
          const post =
            bucket.posts[postIndexes[bucketIndex]];

          postIndexes[bucketIndex]++;

          const postId = Number(post.id);

          if (!usedPostIds.has(postId)) {
            usedPostIds.add(postId);
            return post;
          }
        }

        return null;
      };

      // =====================================
      // G. FETCH ALL REACTIONS
      // =====================================

      const allPostIds = [
        ...new Set(
          visiblePosts.flatMap((post) => {
            const seriesMembers =
              seriesPostsByRepresentative.get(Number(post.id)) ?? [post];

            return seriesMembers.map((member) => Number(member.id));
          }),
        ),
      ];

      const allReactions =
        allPostIds.length > 0
          ? await this.prisma.client.orm.public.PostReaction
            .where((item: any) =>
              item.postId.in(allPostIds),
            )
            .all()
          : [];

      // =====================================
      // H. CALCULATE ENGAGEMENT SCORE
      // APPRECIATE + HELPFUL ONLY
      // =====================================

      const engagementScores = visiblePosts.map((post) => {

        const seriesMembers =
          seriesPostsByRepresentative.get(Number(post.id)) ?? [post];

        const seriesMemberIds = new Set(
          seriesMembers.map((item) => Number(item.id)),
        );

        const appreciateCount = allReactions.filter(
          (reaction: any) =>
            seriesMemberIds.has(Number(reaction.postId)) &&
            reaction.reactionType === 'APPRECIATE',
        ).length;

        const helpfulCount = allReactions.filter(
          (reaction: any) =>
            seriesMemberIds.has(Number(reaction.postId)) &&
            reaction.reactionType === 'HELPFUL',
        ).length;

        return {
          post,
          appreciateCount,
          helpfulCount,
          score: appreciateCount + helpfulCount,
        };
      });

      // =====================================
      // I. BUILD FEED IN BATCHES OF 10
      // 6 SKILL + 4 ENGAGEMENT
      // =====================================

      const finalFeed: typeof visiblePosts = [];

      let batchIndex = 0;

      while (true) {
        const beforeCount = finalFeed.length;

        const skillBatch: typeof visiblePosts = [];
        const engagementBatch: typeof visiblePosts = [];

        // =====================================
        // 1. SELECT 6 SKILL POSTS
        // =====================================

        for (let i = 0; i < skillQuotaData.length; i++) {
          const bucket = skillQuotaData[i];

          for (let j = 0; j < bucket.postQuota; j++) {
            const post = getNextSkillPost(i);

            if (post) {
              skillBatch.push(post);
            }
          }
        }

        // =====================================
        // 2. FILL MISSING SKILL SLOTS
        // =====================================

        while (skillBatch.length < 6) {
          let selectedPost:
            (typeof visiblePosts)[number] | null = null;

          for (let i = 0; i < skillQuotaData.length; i++) {
            selectedPost = getNextSkillPost(i);

            if (selectedPost) {
              break;
            }
          }

          if (!selectedPost) {
            break;
          }

          skillBatch.push(selectedPost);
        }

        // =====================================
        // 3. GET ALL REMAINING ENGAGEMENT POSTS
        // =====================================

        const remainingEngagementPosts =
          engagementScores.filter(
            (item) =>
              !usedPostIds.has(Number(item.post.id)),
          );

        // =====================================
        // 4. RANDOMLY SELECT 4 POSTS
        // 0 REACTION POSTS ALSO INCLUDED
        // =====================================

        const randomlySelectedEngagementPosts =
          shufflePosts(remainingEngagementPosts).slice(0, 4);

        // =====================================
        // 5. SORT SELECTED POSTS BY REACTION SCORE
        // HIGH REACTIONS FIRST, ZERO LAST
        // =====================================

        const selectedEngagementPosts =
          randomlySelectedEngagementPosts.sort(
            (a, b) => b.score - a.score,
          );

        // =====================================
        // 6. ADD 4 ENGAGEMENT POSTS
        // =====================================

        for (const item of selectedEngagementPosts) {
          const postId = Number(item.post.id);

          if (!usedPostIds.has(postId)) {
            usedPostIds.add(postId);
            engagementBatch.push(item.post);
          }
        }


        // =====================================
        // 8. FINAL BATCH
        // =====================================

        const currentBatch = [
          ...skillBatch,
          ...engagementBatch,
        ];

        if (currentBatch.length === 0) {
          break;
        }

        finalFeed.push(...currentBatch);

        console.log(
          `[EXPANDED] Batch ${batchIndex + 1}:`,
          {
            skillPosts: skillBatch.map(
              (post) => Number(post.id),
            ),
            engagementPosts: engagementBatch.map(
              (post) => Number(post.id),
            ),
            totalPosts: currentBatch.length,
          },
        );

        batchIndex++;

        if (finalFeed.length === beforeCount) {
          break;
        }
      }

      orderedPosts = finalFeed;

      console.log(
        '[EXPANDED] Final Ordered Post IDs:',
        orderedPosts.map((post) => Number(post.id)),
      );

      console.log(
        '[EXPANDED] Total Posts:',
        orderedPosts.length,
      );

      console.log('========== EXPANDED FEED END ==========');
    }


    // =====================================
    // 9. OFFSET PAGINATION
    // =====================================

    const totalPosts = orderedPosts.length;

    const items = orderedPosts.slice(
      offset,
      offset + pageSize,
    );

    const nextOffset = offset + items.length;

    const hasMore = nextOffset < totalPosts;

    const nextCursor = hasMore
      ? String(nextOffset)
      : null;


    // =====================================
    // 7. GET ALL RESPONSE POSTS
    // REPRESENTATIVE + SERIES MEMBERS
    // =====================================

    const responsePosts = items.flatMap((post) => {
      return (
        seriesPostsByRepresentative.get(Number(post.id)) ?? [post]
      );
    });

    const responsePostIds = [
      ...new Set(responsePosts.map((post) => Number(post.id))),
    ];

    // =====================================
    // FETCH SERIES DETAILS
    // =====================================

    const seriesIds = [
      ...new Set(
        items
          .map((post) => Number(post.seriesId))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];

    const seriesDetails =
      seriesIds.length > 0
        ? await this.prisma.client.orm.public.Series
          .where((series: any) => series.id.in(seriesIds))
          .all()
        : [];

    // =====================================
    // 8. FETCH USERS
    // =====================================

    const userIds = [
      ...new Set(
        responsePosts.map((post) => Number(post.userId)),
      ),
    ];

    const users =
      userIds.length > 0
        ? await this.prisma.client.orm.public.User
          .where((user) => user.id.in(userIds))
          .all()
        : [];

    const userProfiles =
      userIds.length > 0
        ? await this.prisma.client.orm.public.UserProfile
          .where((profile) => profile.userId.in(userIds))
          .all()
        : [];

    // =====================================
    // 9. FETCH MEDIA
    // =====================================

    const media =
      responsePostIds.length > 0
        ? await this.prisma.client.orm.public.PostMedia
          .where((item) => item.postId.in(responsePostIds))
          .orderBy([
            (item) => item.position.asc(),
            (item) => item.sequence.asc(),
          ])
          .all()
        : [];

    // =====================================
    // 10. FETCH POST SKILLS
    // =====================================

    const postSkills =
      responsePostIds.length > 0
        ? await this.prisma.client.orm.public.PostSkill
          .where((item: any) =>
            item.postId.in(responsePostIds),
          )
          .all()
        : [];

    const skillIds = [
      ...new Set(
        postSkills.map((item: any) => Number(item.skillId)),
      ),
    ];

    const skills =
      skillIds.length > 0
        ? await this.prisma.client.orm.public.Skill
          .where((skill: any) => skill.id.in(skillIds))
          .all()
        : [];

    // =====================================
    // 11. FETCH REACTIONS
    // =====================================

    const reactions =
      responsePostIds.length > 0
        ? await this.prisma.client.orm.public.PostReaction
          .where((item: any) =>
            item.postId.in(responsePostIds),
          )
          .all()
        : [];

    // =====================================
    // 12. FETCH LEARNING RECORDS
    // =====================================

    const learningRecords =
      responsePostIds.length > 0
        ? await this.prisma.client.orm.public.PostLearning
          .where((item: any) =>
            item.postId.in(responsePostIds),
          )
          .all()
        : [];

    // =====================================
    // 13. BUILD COMPLETE POST RESPONSE
    // =====================================

    const buildPostFeedItem = (
      post: (typeof visiblePosts)[number],
    ) => {
      const currentPostId = Number(post.id);

      return {
        ...post,

        user: {
          name:
            users.find(
              (user) =>
                Number(user.id) === Number(post.userId),
            )?.name ?? null,

          avatarUrl:
            userProfiles.find(
              (profile) =>
                Number(profile.userId) === Number(post.userId),
            )?.avatarUrl ?? null,
        },

        media: media.filter(
          (item) => Number(item.postId) === currentPostId,
        ),

        skills: postSkills
          .filter(
            (postSkill: any) =>
              Number(postSkill.postId) === currentPostId,
          )
          .map((postSkill: any) => {
            const skill = skills.find(
              (item: any) =>
                Number(item.id) === Number(postSkill.skillId),
            );

            return skill
              ? {
                skillId: Number(skill.id),
                skillName: String(skill.name),
              }
              : null;
          })
          .filter((skill) => skill !== null),

        reactionCounts: {
          APPRECIATE: reactions.filter(
            (reaction: any) =>
              Number(reaction.postId) === currentPostId &&
              reaction.reactionType === 'APPRECIATE',
          ).length,

          HELPFUL: reactions.filter(
            (reaction: any) =>
              Number(reaction.postId) === currentPostId &&
              reaction.reactionType === 'HELPFUL',
          ).length,
        },

        learningCount: learningRecords.filter(
          (item: any) =>
            Number(item.postId) === currentPostId,
        ).length,
      };
    };

    // =====================================
    // 14. ATTACH SERIES POSTS TO FEED ITEM
    // =====================================

    const itemsWithMedia = items.map((post) => {
      const representativePostId = Number(post.id);

      const seriesMembers =
        seriesPostsByRepresentative.get(representativePostId);

      const feedItem = buildPostFeedItem(post);

      // Normal post: no Series metadata
      if (!seriesMembers) {
        return feedItem;
      }

      const series = seriesDetails.find(
        (item: any) =>
          Number(item.id) === Number(post.seriesId),
      );

      return {
        ...feedItem,

        series: series
          ? {
            id: Number(series.id),
            name: series.name,
            description: series.description,
            coverImage: series.coverImage,
          }
          : null,

        seriesPosts: seriesMembers.map((seriesPost) =>
          buildPostFeedItem(seriesPost),
        ),

        totalSeriesPosts: seriesMembers.length,
      };
    });

    // =====================================
    // 14. RESPONSE
    // =====================================

    console.log(
      '[FEED] Final Post IDs:',
      items.map((post) => Number(post.id)),
    );

    console.log('[FEED] Has More:', hasMore);
    console.log('========== FEED REQUEST END ==========');

    return {
      success: true,

      feedMode: personalizedFeed.feedMode,

      highlightedSkill: personalizedFeed.highlightedSkill,

      skillDistribution:
        personalizedFeed.skillDistribution.map((item) => ({
          skillId: item.skillId,
          skillName: item.skillName,
          points: item.points,
          percentage: item.percentage,
          postsPer10: item.postQuota,
        })),

      data: itemsWithMedia,

      pagination: {
        limit: pageSize,
        hasMore,
        nextCursor
      },
    };
  }

  async getMyPostsByMediaType(
    userId: number,
    mediaType: 'IMAGE' | 'VIDEO' | 'DOCUMENT',
  ) {
    const totalStartTime = Date.now();

    console.log('\n========== GET MY POSTS BY MEDIA TYPE START ==========');
    console.log('[GET MY POSTS] Request:', {
      userId,
      mediaType,
      startedAt: new Date().toISOString(),
    });

    const postsQueryStartTime = Date.now();

    const posts = await this.prisma.client.orm.public.Post
      .where((post) => post.userId.eq(userId))
      .where((post) => post.deletedAt.isNull())
      .orderBy([
        (post) => post.createdAt.desc(),
        (post) => post.id.desc(),
      ])
      .all();

    console.log('[GET MY POSTS] Posts database query completed:', {
      durationMs: Date.now() - postsQueryStartTime,
      totalPosts: posts.length,
    });

    const postIds = posts.map((post) => post.id);

    const mediaQueryStartTime = Date.now();

    const media = postIds.length > 0
      ? await this.prisma.client.orm.public.PostMedia
        .where((item) => item.postId.in(postIds))
        .where((item) => item.mediaType.eq(mediaType))
        .orderBy([
          (item) => item.position.asc(),
          (item) => item.sequence.asc(),
        ])
        .all()
      : [];

    console.log('[GET MY POSTS] Media database query completed:', {
      durationMs: Date.now() - mediaQueryStartTime,
      mediaType,
      totalMedia: media.length,
    });

    // =====================================
    // 1. FILTER POSTS BY MEDIA TYPE
    // =====================================

    const filterStartTime = Date.now();

    const matchingPostIds = new Set(
      media.map((item) => Number(item.postId)),
    );

    const matchingPosts = posts.filter(
      (post) => matchingPostIds.has(Number(post.id)),
    );

    console.log('[GET MY POSTS] Filter posts completed:', {
      durationMs: Date.now() - filterStartTime,
      matchingPosts: matchingPosts.length,
    });

    // =====================================
    // 2. FETCH SERIES DETAILS
    // =====================================

    const seriesQueryStartTime = Date.now();

    const seriesIds = [
      ...new Set(
        matchingPosts
          .filter((post: any) => post.seriesId !== null)
          .map((post: any) => Number(post.seriesId)),
      ),
    ];

    const seriesDetails = seriesIds.length > 0
      ? await this.prisma.client.orm.public.Series
        .where((series: any) => series.id.in(seriesIds))
        .all()
      : [];

    console.log('[GET MY POSTS] Series database query completed:', {
      durationMs: Date.now() - seriesQueryStartTime,
      totalSeriesIds: seriesIds.length,
      totalSeriesDetails: seriesDetails.length,
    });

    // =====================================
    // 3. GROUP SERIES POSTS
    // =====================================

    const groupingStartTime = Date.now();

    const processedSeriesIds = new Set<number>();

    const result: any[] = [];

    for (const post of matchingPosts) {

      // Normal post
      if (
        post.seriesId === null ||
        post.seriesId === undefined
      ) {
        result.push({
          ...post,
          media: media.filter(
            (item) => Number(item.postId) === Number(post.id),
          ),
        });

        continue;
      }

      const seriesId = Number(post.seriesId);

      // Already processed Series
      if (processedSeriesIds.has(seriesId)) {
        continue;
      }

      processedSeriesIds.add(seriesId);

      // Get matching media posts of this Series
      const seriesPosts = matchingPosts
        .filter(
          (item: any) =>
            Number(item.seriesId) === seriesId,
        )
        .sort((a: any, b: any) => {
          const timeDifference =
            Number(
              (a.createdAt as Temporal.Instant).epochMilliseconds,
            ) -
            Number(
              (b.createdAt as Temporal.Instant).epochMilliseconds,
            );

          return timeDifference !== 0
            ? timeDifference
            : Number(a.id) - Number(b.id);
        });

      if (seriesPosts.length === 0) {
        continue;
      }

      // Oldest matching post becomes representative
      const representativePost = seriesPosts[0];

      const series = seriesDetails.find(
        (item: any) =>
          Number(item.id) === seriesId,
      );

      result.push({
        ...representativePost,

        media: media.filter(
          (item) =>
            Number(item.postId) === Number(representativePost.id),
        ),

        series: series
          ? {
            id: Number(series.id),
            name: series.name,
            description: series.description,
            coverImage: series.coverImage,
          }
          : null,

        seriesPosts: seriesPosts.map((seriesPost: any) => ({
          ...seriesPost,

          media: media.filter(
            (item) =>
              Number(item.postId) === Number(seriesPost.id),
          ),
        })),

        totalSeriesPosts: seriesPosts.length,
      });
    }

    console.log('[GET MY POSTS] Series grouping completed:', {
      durationMs: Date.now() - groupingStartTime,
      totalResults: result.length,
      processedSeries: processedSeriesIds.size,
    });

    // =====================================
    // 4. RESPONSE
    // =====================================

    console.log('[GET MY POSTS] TOTAL EXECUTION TIME:', {
      userId,
      mediaType,
      durationMs: Date.now() - totalStartTime,
      durationSeconds: (
        (Date.now() - totalStartTime) / 1000
      ).toFixed(2),
    });

    console.log('========== GET MY POSTS COMPLETED ==========\n');

    return {
      success: true,
      data: result,
    };
  }


  async getMyPostsCounts(userId: number) {
    const posts = await this.prisma.client.orm.public.Post
      .where((post) => post.userId.eq(userId))
      .where((post) => post.deletedAt.isNull())
      .all();

    const postIds = posts.map((post) => post.id);

    const media = postIds.length > 0
      ? await this.prisma.client.orm.public.PostMedia
        .where((item) => item.postId.in(postIds))
        .all()
      : [];

    const imagePostIds = new Set(
      media
        .filter((item) => item.mediaType === 'IMAGE')
        .map((item) => item.postId),
    );

    const videoPostIds = new Set(
      media
        .filter((item) => item.mediaType === 'VIDEO')
        .map((item) => item.postId),
    );

    const documentPostIds = new Set(
      media
        .filter((item) => item.mediaType === 'DOCUMENT')
        .map((item) => item.postId),
    );

    return {
      success: true,
      data: {
        totalPosts: posts.length,
        imageCount: imagePostIds.size,
        videoCount: videoPostIds.size,
        documentCount: documentPostIds.size,
      },
    };
  }

  async getMyPostsEngagementCounts(userId: number) {
    const myPosts = await this.prisma.client.orm.public.Post
      .where((post) => post.userId.eq(userId))
      .where((post) => post.deletedAt.isNull())
      .all();

    const postIds = myPosts.map((post) => post.id);

    if (postIds.length === 0) {
      return {
        success: true,
        data: {
          appreciateCount: 0,
          helpfulCount: 0,
          learnedCount: 0,
        },
      };
    }

    const reactions = await this.prisma.client.orm.public.PostReaction
      .where((reaction) => reaction.postId.in(postIds))
      .all();

    const learningRecords = await this.prisma.client.orm.public.PostLearning
      .where((learning) => learning.postId.in(postIds))
      .all();

    return {
      success: true,
      data: {
        appreciateCount: reactions.filter(
          (reaction) => reaction.reactionType === 'APPRECIATE',
        ).length,

        helpfulCount: reactions.filter(
          (reaction) => reaction.reactionType === 'HELPFUL',
        ).length,

        learnedCount: learningRecords.length,
      },
    };
  }




  async getMyPostsDailyStats(userId: number) {

    // =====================================
    // GET TODAY DATE RANGE (IST)
    // =====================================

    const now = new Date();

    // IST = UTC + 5:30
    const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

    const istNow = new Date(now.getTime() + IST_OFFSET_MS);

    const year = istNow.getUTCFullYear();
    const month = istNow.getUTCMonth();
    const day = istNow.getUTCDate();

    // Today's 00:00 IST converted to UTC
    const startOfToday = new Date(
      Date.UTC(year, month, day) - IST_OFFSET_MS,
    );

    // Tomorrow's 00:00 IST converted to UTC
    const startOfTomorrow = new Date(
      Date.UTC(year, month, day + 1) - IST_OFFSET_MS,
    );

    // Check whether record belongs to today (IST)
    const isToday = (createdAt: any): boolean => {

      const timestamp = new Date(
        String(createdAt),
      ).getTime();

      return (
        Number.isFinite(timestamp) &&
        timestamp >= startOfToday.getTime() &&
        timestamp < startOfTomorrow.getTime()
      );
    };

    // =====================================
    // GET MY POSTS
    // =====================================

    const myPosts = await this.prisma.client.orm.public.Post
      .where((post) => post.userId.eq(userId))
      .where((post) => post.deletedAt.isNull())
      .all();

    // =====================================
    // FILTER ONLY TODAY'S POSTS
    // =====================================

    const todayPosts = myPosts.filter(
      (post) => isToday(post.createdAt),
    );

    const todayPostCount = todayPosts.length;

    // Only today's post IDs
    const postIds = todayPosts.map(
      (post) => post.id,
    );

    // =====================================
    // DEFAULT COUNTS
    // =====================================

    let appreciateCount = 0;
    let helpfulCount = 0;
    let learnedCount = 0;

    // =====================================
    // GET TODAY'S POST ENGAGEMENTS
    // =====================================

    if (postIds.length > 0) {

      // Get reactions only from today's posts
      const reactions = await this.prisma.client.orm.public.PostReaction
        .where((reaction) => reaction.postId.in(postIds))
        .all();

      // Only reactions created today
      const todayReactions = reactions.filter(
        (reaction) => isToday(reaction.createdAt),
      );

      // APPRECIATE count
      appreciateCount = todayReactions.filter(
        (reaction) => reaction.reactionType === 'APPRECIATE',
      ).length;

      // HELPFUL count
      helpfulCount = todayReactions.filter(
        (reaction) => reaction.reactionType === 'HELPFUL',
      ).length;

      // Get learning records only from today's posts
      const learningRecords = await this.prisma.client.orm.public.PostLearning
        .where((learning) => learning.postId.in(postIds))
        .all();

      // Only learning records created today
      learnedCount = learningRecords.filter(
        (learning) => isToday(learning.createdAt),
      ).length;
    }

    // =====================================
    // RESPONSE
    // =====================================

    return {
      success: true,
      data: {
        todayPostCount,
        appreciateCount,
        helpfulCount,
        learnedCount,
      },
    };
  }


  async getMyPostsLearnedCount(userId: number) {
    const myPosts = await this.prisma.client.orm.public.Post
      .where((post) => post.userId.eq(userId))
      .where((post) => post.deletedAt.isNull())
      .all();

    const postIds = myPosts.map((post) => post.id);

    if (postIds.length === 0) {
      return {
        success: true,
        data: {
          learnedCount: 0,
        },
      };
    }

    const learningRecords =
      await this.prisma.client.orm.public.PostLearning
        .where((learning) => learning.postId.in(postIds))
        .all();

    return {
      success: true,
      data: {
        learnedCount: learningRecords.length,
      },
    };
  }


  async setPostReaction(
    postId: number,
    userId: number,
    reactionType: 'APPRECIATE' | 'HELPFUL',
  ) {
    // Validate post exists
    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    // Add reaction job to background queue
    const job = await this.reactionsQueue.add(
      'reaction-action',
      {
        action: 'ADD_REACTION',
        postId,
        userId,
        reactionType,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    );

    return {
      success: true,
      message: 'Reaction added to processing queue',
      jobId: job.id,
    };
  }


  async removePostReaction(
    postId: number,
    userId: number,
    reactionType: 'APPRECIATE' | 'HELPFUL',
  ) {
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

    const job = await this.reactionsQueue.add(
      'reaction-action',
      {
        action: 'REMOVE_REACTION',
        postId,
        userId,
        reactionType,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    );

    return {
      success: true,
      message: 'Reaction removal added to processing queue',
      jobId: job.id,
    };
  }

  async getPostReactions(
    postId: number,
    userId: number,
  ) {
    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const reactions =
      await this.prisma.client.orm.public.PostReaction
        .where({
          postId,
        })
        .all();

    // Get all reactions made by the logged-in user
    const myReactions = reactions
      .filter((reaction) => reaction.userId === userId)
      .map((reaction) => reaction.reactionType);

    return {
      success: true,
      postId,

      counts: {
        APPRECIATE: reactions.filter(
          (reaction) => reaction.reactionType === 'APPRECIATE',
        ).length,

        HELPFUL: reactions.filter(
          (reaction) => reaction.reactionType === 'HELPFUL',
        ).length,
      },

      myReactions,
    };
  }

  // =====================================
  // GET POST LEARNING DETAILS
  // =====================================

  async getPostLearning(
    postId: number,
    userId: number,
  ) {
    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const learningRecords =
      await this.prisma.client.orm.public.PostLearning
        .where({
          postId,
        })
        .all();

    const myLearning = learningRecords.find(
      (learning) => learning.userId === userId,
    );

    return {
      success: true,
      postId,
      learningCount: learningRecords.length,
      isLearned: !!myLearning,
    };
  }

  async markPostLearned(
    postId: number,
    userId: number,
  ) {
    // 1. Check post exists
    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    // 2. Check already learned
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
        data: existingLearning,
      };
    }

    // 3. Add job to BullMQ queue
    const job = await this.reactionsQueue.add(
      'reaction-action',
      {
        action: 'MARK_LEARNED',
        postId,
        userId,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    );

    // 4. Return queue response
    return {
      success: true,
      message: 'Post learning added to processing queue',
      jobId: job.id,
    };
  }

  async unmarkPostLearned(
    postId: number,
    userId: number,
  ) {
    // 1. Check existing learning record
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

    // 2. Add job to BullMQ queue
    const job = await this.reactionsQueue.add(
      'reaction-action',
      {
        action: 'UNMARK_LEARNED',
        postId,
        userId,
      },
      {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: 100,
        removeOnFail: 500,
      },
    );

    // 3. Return queue response
    return {
      success: true,
      message: 'Post learning removal added to processing queue',
      jobId: job.id,
    };
  }


  async deletePost(postId: number, userId: number) {
    // Check that this post belongs to the logged-in user
    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        userId: userId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException(
        'Post not found or you do not have permission to delete it',
      );
    }

    // Soft delete: mark the post as deleted
    await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        userId: userId,
        deletedAt: null,
      })
      .update({
        deletedAt: Temporal.Now.instant(),
      });

    // Notify connected clients
    this.postsGateway.emitPostUpdate({
      type: 'POST_DELETED',
      postId,
      userId,
    });

    return {
      success: true,
      message: 'Post deleted successfully',
    };
  }

  // =====================================
  // GET POSTS BY PROFILE USER ID
  // =====================================


  async getProfilePosts(
    viewerId: number,
    profileUserId: number,
    cursor?: number,
  ) {
    const pageSize = 10;

    // =====================================
    // 1. VALIDATE USER IDs
    // =====================================

    if (
      !Number.isInteger(viewerId) ||
      viewerId <= 0 ||
      !Number.isInteger(profileUserId) ||
      profileUserId <= 0
    ) {
      throw new BadRequestException('Invalid user ID');
    }

    // =====================================
    // 2. CHECK PROFILE USER
    // =====================================

    const profileUser = await this.prisma.client.orm.public.User
      .where((user) => user.id.eq(profileUserId))
      .first();

    if (!profileUser) {
      throw new NotFoundException('Profile user not found');
    }

    // =====================================
    // 3. CHECK ACCEPTED CONNECTION
    // =====================================

    const connections =
      await this.prisma.client.orm.public.Connection
        .where((connection) =>
          connection.status.eq('ACCEPTED'),
        )
        .all();

    const isConnected = connections.some(
      (connection) =>
        (connection.requesterId === viewerId &&
          connection.receiverId === profileUserId) ||
        (connection.requesterId === profileUserId &&
          connection.receiverId === viewerId),
    );

    // =====================================
    // 4. FETCH PROFILE POSTS
    // =====================================

    const allPosts = await this.prisma.client.orm.public.Post
      .where((post) => post.userId.eq(profileUserId))
      .where((post) => post.status.eq('PUBLISHED'))
      .where((post) => post.deletedAt.isNull())
      .where((post) => post.publishedAt.isNotNull())
      .orderBy([
        (post) => post.createdAt.desc(),
        (post) => post.id.desc(),
      ])
      .all();

    // =====================================
    // 5. APPLY VISIBILITY AND MODERATION
    // =====================================

    const visiblePosts = allPosts.filter((post) => {
      if (viewerId === profileUserId) {
        return true;
      }

      if (post.moderation_status !== 'APPROVED') {
        return false;
      }

      if (post.visibility === 'PUBLIC') {
        return true;
      }

      if (post.visibility === 'CONNECTIONS') {
        return isConnected;
      }

      return false;
    });

    // =====================================
    // 6. GROUP SERIES POSTS
    // =====================================

    const seriesGroups = new Map<
      number,
      (typeof visiblePosts)[number][]
    >();

    const displayPosts: typeof visiblePosts = [];

    for (const post of visiblePosts) {
      const seriesId = Number(post.seriesId);

      // Normal post remains unchanged.
      if (!Number.isInteger(seriesId) || seriesId <= 0) {
        displayPosts.push(post);
        continue;
      }

      const existingGroup = seriesGroups.get(seriesId);

      if (existingGroup) {
        existingGroup.push(post);
      } else {
        seriesGroups.set(seriesId, [post]);

        // First visible post is the representative.
        displayPosts.push(post);
      }
    }

    // =====================================
    // 7. CURSOR PAGINATION
    // =====================================

    let startIndex = 0;

    if (cursor !== undefined) {
      if (!Number.isInteger(cursor) || cursor <= 0) {
        throw new BadRequestException(
          'Invalid profile posts cursor',
        );
      }

      const cursorIndex = displayPosts.findIndex(
        (post) => Number(post.id) === cursor,
      );

      if (cursorIndex === -1) {
        throw new NotFoundException(
          'Profile posts cursor not found',
        );
      }

      startIndex = cursorIndex + 1;
    }

    const items = displayPosts.slice(
      startIndex,
      startIndex + pageSize,
    );

    const hasMore =
      displayPosts.length > startIndex + pageSize;

    // =====================================
    // 8. GET REPRESENTATIVE + SERIES MEMBERS
    // =====================================

    const responsePosts = items.flatMap((post) => {
      const seriesId = Number(post.seriesId);

      if (!Number.isInteger(seriesId) || seriesId <= 0) {
        return [post];
      }

      return seriesGroups.get(seriesId) ?? [post];
    });

    const responsePostIds = [
      ...new Set(
        responsePosts.map((post) => Number(post.id)),
      ),
    ];

    // =====================================
    // 9. FETCH SERIES DETAILS
    // =====================================

    const seriesIds = [
      ...new Set(
        items
          .map((post) => Number(post.seriesId))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];

    const seriesDetails = seriesIds.length > 0
      ? await this.prisma.client.orm.public.Series
        .where((series: any) => series.id.in(seriesIds))
        .all()
      : [];

    // =====================================
    // 10. FETCH PROFILE INFORMATION
    // =====================================

    const userProfile =
      await this.prisma.client.orm.public.UserProfile
        .where((profile) => profile.userId.eq(profileUserId))
        .first();

    // =====================================
    // 11. FETCH MEDIA
    // =====================================

    const media = responsePostIds.length > 0
      ? await this.prisma.client.orm.public.PostMedia
        .where((item) => item.postId.in(responsePostIds))
        .orderBy([
          (item) => item.position.asc(),
          (item) => item.sequence.asc(),
        ])
        .all()
      : [];

    // =====================================
    // 12. FETCH REACTIONS
    // =====================================

    const reactions = responsePostIds.length > 0
      ? await this.prisma.client.orm.public.PostReaction
        .where((reaction) => reaction.postId.in(responsePostIds))
        .all()
      : [];

    // =====================================
    // 13. FETCH LEARNING RECORDS
    // =====================================

    const learningRecords = responsePostIds.length > 0
      ? await this.prisma.client.orm.public.PostLearning
        .where((learning) => learning.postId.in(responsePostIds))
        .all()
      : [];

    // =====================================
    // 14. BUILD COMPLETE POST RESPONSE
    // =====================================

    const buildPostResponse = (
      post: (typeof visiblePosts)[number],
    ) => {
      const currentPostId = Number(post.id);

      const postReactions = reactions.filter(
        (reaction) =>
          Number(reaction.postId) === currentPostId,
      );

      const postLearningRecords = learningRecords.filter(
        (learning) =>
          Number(learning.postId) === currentPostId,
      );

      return {
        ...post,

        user: {
          name: profileUser.name ?? null,
          avatarUrl: userProfile?.avatarUrl ?? null,
        },

        media: media.filter(
          (item) =>
            Number(item.postId) === currentPostId,
        ),

        reactionCounts: {
          APPRECIATE: postReactions.filter(
            (reaction) =>
              reaction.reactionType === 'APPRECIATE',
          ).length,

          HELPFUL: postReactions.filter(
            (reaction) =>
              reaction.reactionType === 'HELPFUL',
          ).length,
        },

        learningCount: postLearningRecords.length,
      };
    };

    // =====================================
    // 15. ATTACH SERIES TO PROFILE POSTS
    // =====================================

    const itemsWithMedia = items.map((post) => {
      const seriesId = Number(post.seriesId);

      const postResponse = buildPostResponse(post);

      // Normal post: no Series metadata.
      if (!Number.isInteger(seriesId) || seriesId <= 0) {
        return postResponse;
      }

      const members = seriesGroups.get(seriesId) ?? [post];

      const series = seriesDetails.find(
        (item: any) => Number(item.id) === seriesId,
      );

      return {
        ...postResponse,

        series: series
          ? {
            id: Number(series.id),
            name: series.name,
            description: series.description,
            coverImage: series.coverImage,
          }
          : null,

        seriesPosts: members.map((seriesPost) =>
          buildPostResponse(seriesPost),
        ),

        totalSeriesPosts: members.length,
      };
    });

    // =====================================
    // 16. RESPONSE
    // =====================================

    const lastPost = items[items.length - 1];

    return {
      success: true,
      profileUserId,
      data: itemsWithMedia,

      pagination: {
        limit: pageSize,
        hasMore,
        nextCursor: hasMore && lastPost
          ? lastPost.id
          : null,
      },
    };
  }

  async getLearningSkillStats(userId: number) {
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('Invalid user ID');
    }

    // 1. Get only LEARNING skills of logged-in user
    const userSkills =
      await this.prisma.client.orm.public.UserSkill
        .where({
          userId,
          relationshipType: 'LEARNING',
        })
        .all();

    if (userSkills.length === 0) {
      return {
        success: true,
        totalSkills: 0,
        data: [],
      };
    }

    const skillIds = [
      ...new Set(
        userSkills.map((item: any) => Number(item.skillId)),
      ),
    ];

    // 2. Fetch skill details
    const skills =
      await this.prisma.client.orm.public.Skill
        .where((skill: any) => skill.id.in(skillIds))
        .all();

    // 3. Get user's unique explored posts
    const explorations =
      await this.prisma.client.orm.public.UserPostExploration
        .where({ userId })
        .all();

    const exploredPostIds = [
      ...new Set(
        explorations.map((item: any) => Number(item.postId)),
      ),
    ];

    // 4. Get PostSkill mapping
    const postSkills =
      exploredPostIds.length > 0
        ? await this.prisma.client.orm.public.PostSkill
          .where((item: any) =>
            item.postId.in(exploredPostIds),
          )
          .all()
        : [];

    // 5. Get only posts matching user's LEARNING skills
    const matchingPostSkills = postSkills.filter(
      (item: any) =>
        skillIds.includes(Number(item.skillId)),
    );

    const matchingPostIds = [
      ...new Set(
        matchingPostSkills.map(
          (item: any) => Number(item.postId),
        ),
      ),
    ];

    // 6. Fetch reactions for matching explored posts
    const reactions =
      matchingPostIds.length > 0
        ? await this.prisma.client.orm.public.PostReaction
          .where((item: any) =>
            item.postId.in(matchingPostIds),
          )
          .all()
        : [];

    // 7. Fetch learned records for matching explored posts
    const learningRecords =
      matchingPostIds.length > 0
        ? await this.prisma.client.orm.public.PostLearning
          .where((item: any) =>
            item.postId.in(matchingPostIds),
          )
          .all()
        : [];

    // 8. Prepare skill-wise statistics
    const data = skills
      .filter((skill: any) =>
        skillIds.includes(Number(skill.id)),
      )
      .map((skill: any) => {
        const skillId = Number(skill.id);

        // All unique explored posts belonging to this skill
        const skillPostIds = new Set(
          matchingPostSkills
            .filter(
              (item: any) =>
                Number(item.skillId) === skillId,
            )
            .map((item: any) => Number(item.postId)),
        );

        const postIds = [...skillPostIds];

        // Count APPRECIATE reactions
        const appreciateCount = reactions.filter(
          (item: any) =>
            skillPostIds.has(Number(item.postId)) &&
            item.reactionType === 'APPRECIATE',
        ).length;

        // Count HELPFUL reactions
        const helpfulCount = reactions.filter(
          (item: any) =>
            skillPostIds.has(Number(item.postId)) &&
            item.reactionType === 'HELPFUL',
        ).length;

        // Count LEARNED records
        const learnedCount = learningRecords.filter(
          (item: any) =>
            skillPostIds.has(Number(item.postId)),
        ).length;

        return {
          skillId,
          skillName: skill.name,

          exploredPostCount: postIds.length,

          reactionRanking: {
            APPRECIATE: appreciateCount,
            HELPFUL: helpfulCount,
            LEARNED: learnedCount,
          },
        };
      });

    return {
      success: true,
      totalSkills: data.length,
      data,
    };
  }




  async getRecentlyLearnedPosts(userId: number) {
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('Invalid user ID');
    }

    // =====================================
    // 1. GET ALL USER LEARNING RECORDS
    // =====================================

    const allLearningRecords =
      await this.prisma.client.orm.public.PostLearning
        .where({ userId })
        .orderBy((item: any) => item.createdAt.desc())
        .all();

    if (allLearningRecords.length === 0) {
      return {
        success: true,
        totalPosts: 0,
        data: [],
      };
    }

    // =====================================
    // 2. CONVERT DATE TO TIMESTAMP
    // =====================================

    const getTimestamp = (date: any): number => {
      if (date instanceof Date) {
        return date.getTime();
      }

      if (
        date &&
        typeof date.epochMilliseconds === 'number'
      ) {
        return date.epochMilliseconds;
      }

      return new Date(String(date)).getTime();
    };

    // =====================================
    // 3. FILTER LAST 24 HOURS
    // =====================================

    const now = Date.now();
    const twentyFourHoursAgo =
      now - 24 * 60 * 60 * 1000;

    const recentLearningRecords =
      allLearningRecords.filter((record: any) => {
        const learnedTimestamp =
          getTimestamp(record.createdAt);

        return (
          Number.isFinite(learnedTimestamp) &&
          learnedTimestamp >= twentyFourHoursAgo &&
          learnedTimestamp <= now
        );
      });

    if (recentLearningRecords.length === 0) {
      return {
        success: true,
        totalPosts: 0,
        data: [],
      };
    }

    // =====================================
    // 4. GET RECENTLY LEARNED POST IDS
    // =====================================

    const recentPostIds = [
      ...new Set(
        recentLearningRecords.map(
          (item: any) => Number(item.postId),
        ),
      ),
    ];

    // =====================================
    // 5. FETCH POST DETAILS
    // =====================================

    const posts =
      await this.prisma.client.orm.public.Post
        .where((post: any) =>
          post.id.in(recentPostIds),
        )
        .where((post: any) =>
          post.deletedAt.isNull(),
        )
        .all();

    if (posts.length === 0) {
      return {
        success: true,
        totalPosts: 0,
        data: [],
      };
    }

    const postIds = posts.map(
      (post: any) => Number(post.id),
    );

    // =====================================
    // 6. FETCH POST SKILLS
    // No user selected skill restriction
    // =====================================

    const postSkills =
      await this.prisma.client.orm.public.PostSkill
        .where((item: any) =>
          item.postId.in(postIds),
        )
        .all();

    const skillIds = [
      ...new Set(
        postSkills.map(
          (item: any) => Number(item.skillId),
        ),
      ),
    ];

    const skills = skillIds.length > 0
      ? await this.prisma.client.orm.public.Skill
        .where((skill: any) =>
          skill.id.in(skillIds),
        )
        .all()
      : [];

    // =====================================
    // 7. FETCH POST MEDIA
    // =====================================

    const media =
      await this.prisma.client.orm.public.PostMedia
        .where((item: any) =>
          item.postId.in(postIds),
        )
        .orderBy([
          (item) => item.position.asc(),
          (item) => item.sequence.asc(),
        ])
        .all();

    // =====================================
    // 8. FETCH SERIES IDS
    // =====================================

    const seriesIds = [
      ...new Set(
        posts
          .map((post: any) => Number(post.seriesId))
          .filter(
            (id: number) =>
              Number.isInteger(id) && id > 0,
          ),
      ),
    ];

    // =====================================
    // 9. FETCH SERIES MEMBERS
    // =====================================

    const seriesMembers = seriesIds.length > 0
      ? await this.prisma.client.orm.public.Post
        .where((post: any) =>
          post.seriesId.in(seriesIds),
        )
        .where((post: any) =>
          post.deletedAt.isNull(),
        )
        .all()
      : [];

    // =====================================
    // 10. FETCH SERIES DETAILS
    // =====================================

    const seriesDetails = seriesIds.length > 0
      ? await this.prisma.client.orm.public.Series
        .where((series: any) =>
          series.id.in(seriesIds),
        )
        .where((series: any) =>
          series.deletedAt.isNull(),
        )
        .all()
      : [];

    // =====================================
    // 11. FETCH SERIES POST MEDIA
    // =====================================

    const seriesMemberIds = [
      ...new Set(
        seriesMembers.map(
          (post: any) => Number(post.id),
        ),
      ),
    ];

    const seriesMedia = seriesMemberIds.length > 0
      ? await this.prisma.client.orm.public.PostMedia
        .where((item: any) =>
          item.postId.in(seriesMemberIds),
        )
        .orderBy([
          (item) => item.position.asc(),
          (item) => item.sequence.asc(),
        ])
        .all()
      : [];

    // =====================================
    // 12. FETCH SERIES POST SKILLS
    // =====================================

    const seriesPostSkills = seriesMemberIds.length > 0
      ? await this.prisma.client.orm.public.PostSkill
        .where((item: any) =>
          item.postId.in(seriesMemberIds),
        )
        .all()
      : [];

    const seriesSkillIds = [
      ...new Set(
        seriesPostSkills.map(
          (item: any) => Number(item.skillId),
        ),
      ),
    ];

    const seriesSkills = seriesSkillIds.length > 0
      ? await this.prisma.client.orm.public.Skill
        .where((skill: any) =>
          skill.id.in(seriesSkillIds),
        )
        .all()
      : [];

    // =====================================
    // 13. MAP ALL LEARNING RECORDS
    // =====================================

    // Keep all learning records here so that
    // series member isLearned remains accurate.

    const learningRecordMap = new Map<number, any>();

    for (const record of allLearningRecords) {
      learningRecordMap.set(
        Number(record.postId),
        record,
      );
    }

    // =====================================
    // 14. CALCULATE RELATIVE TIME
    // =====================================

    const getTimeAgo = (date: any): string => {
      const timestamp = getTimestamp(date);

      if (!Number.isFinite(timestamp)) {
        return 'Unknown';
      }

      const seconds = Math.max(
        0,
        Math.floor((Date.now() - timestamp) / 1000),
      );

      if (seconds < 60) return 'Just now';

      const minutes = Math.floor(seconds / 60);

      if (minutes < 60) {
        return `${minutes}m ago`;
      }

      const hours = Math.floor(minutes / 60);

      if (hours < 24) {
        return `${hours}h ago`;
      }

      return '24h ago';
    };

    // =====================================
    // 15. BUILD SERIES POST RESPONSE
    // =====================================

    const buildRecentlyLearnedPost = (
      post: any,
      record: any,
      isLearned: boolean,
    ) => {
      const currentPostId = Number(post.id);

      const postSkillIds = seriesPostSkills
        .filter(
          (item: any) =>
            Number(item.postId) === currentPostId,
        )
        .map(
          (item: any) => Number(item.skillId),
        );

      const skillNames = seriesSkills
        .filter((skill: any) =>
          postSkillIds.includes(Number(skill.id)),
        )
        .map((skill: any) => skill.name);

      return {
        postId: currentPostId,
        caption: post.caption ?? null,
        postType: post.postType ?? null,

        skills: skillNames,

        media: seriesMedia
          .filter(
            (item: any) =>
              Number(item.postId) === currentPostId,
          )
          .map((item: any) => ({
            mediaType: item.mediaType,
            mediaUrl: item.mediaUrl,
            thumbnailUrl: item.thumbnailUrl,
          })),

        isLearned,

        learnedAt: record?.createdAt ?? null,

        timeAgo: record
          ? getTimeAgo(record.createdAt)
          : null,
      };
    };

    // =====================================
    // 16. PREPARE RECENTLY LEARNED POSTS
    // =====================================

    const data: any[] = [];
    const addedSeriesIds = new Set<number>();

    for (const record of recentLearningRecords) {
      const postId = Number(record.postId);

      const post = posts.find(
        (item: any) =>
          Number(item.id) === postId,
      );

      if (!post) {
        continue;
      }

      const seriesId = Number(post.seriesId);

      // =====================================
      // NORMAL POST
      // =====================================

      if (
        !Number.isInteger(seriesId) ||
        seriesId <= 0
      ) {
        const postSkillIds = postSkills
          .filter(
            (item: any) =>
              Number(item.postId) === postId,
          )
          .map(
            (item: any) => Number(item.skillId),
          );

        const skillNames = skills
          .filter((skill: any) =>
            postSkillIds.includes(Number(skill.id)),
          )
          .map((skill: any) => skill.name);

        data.push({
          postId,
          caption: post.caption ?? null,
          postType: post.postType ?? null,

          skills: skillNames,

          media: media
            .filter(
              (item: any) =>
                Number(item.postId) === postId,
            )
            .map((item: any) => ({
              mediaType: item.mediaType,
              mediaUrl: item.mediaUrl,
              thumbnailUrl: item.thumbnailUrl,
            })),

          isLearned: true,
          learnedAt: record.createdAt,
          timeAgo: getTimeAgo(record.createdAt),
        });

        continue;
      }

      // =====================================
      // SERIES SHOULD APPEAR ONLY ONCE
      // =====================================

      if (addedSeriesIds.has(seriesId)) {
        continue;
      }

      addedSeriesIds.add(seriesId);

      const series = seriesDetails.find(
        (item: any) =>
          Number(item.id) === seriesId,
      );

      const members = seriesMembers.filter(
        (item: any) =>
          Number(item.seriesId) === seriesId,
      );

      const seriesPosts = members.map(
        (member: any) => {
          const memberRecord =
            learningRecordMap.get(
              Number(member.id),
            );

          return buildRecentlyLearnedPost(
            member,
            memberRecord,
            !!memberRecord,
          );
        },
      );

      const representative =
        buildRecentlyLearnedPost(
          post,
          record,
          true,
        );

      data.push({
        ...representative,

        series: series
          ? {
            id: Number(series.id),
            name: series.name,
            description: series.description,
            coverImage: series.coverImage,
          }
          : null,

        seriesPosts,

        totalSeriesPosts: members.length,
      });
    }

    // =====================================
    // 17. FINAL RESPONSE
    // =====================================

    return {
      success: true,
      totalPosts: data.length,
      data,
    };
  }


  async getRecentlyLearnedPostById(
    postId: number,
    userId: number,
  ) {
    if (
      !Number.isInteger(postId) ||
      postId <= 0 ||
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      throw new BadRequestException('Invalid post ID or user ID');
    }

    // 1. Verify that the logged-in user learned this post
    const learningRecord =
      await this.prisma.client.orm.public.PostLearning
        .where({ postId, userId })
        .first();

    if (!learningRecord) {
      throw new NotFoundException(
        'Learned post not found for this user',
      );
    }

    // 2. Fetch the requested post
    const post =
      await this.prisma.client.orm.public.Post
        .where({ id: postId })
        .where((item: any) => item.deletedAt.isNull())
        .first();

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const seriesId = Number(post.seriesId);

    // 3. Fetch Series posts if this post belongs to a Series
    const seriesPosts =
      Number.isInteger(seriesId) && seriesId > 0
        ? await this.prisma.client.orm.public.Post
          .where({ seriesId })
          .where((item: any) => item.deletedAt.isNull())
          .all()
        : [];

    const posts = [post, ...seriesPosts];

    const postIds = [
      ...new Set(posts.map((item: any) => Number(item.id))),
    ];

    const userIds = [
      ...new Set(posts.map((item: any) => Number(item.userId))),
    ];

    // 4. Fetch users and profiles
    const users = await this.prisma.client.orm.public.User
      .where((item: any) => item.id.in(userIds))
      .all();

    const profiles = await this.prisma.client.orm.public.UserProfile
      .where((item: any) => item.userId.in(userIds))
      .all();

    // 5. Fetch media
    const media = await this.prisma.client.orm.public.PostMedia
      .where((item: any) => item.postId.in(postIds))
      .orderBy([
        (item: any) => item.position.asc(),
        (item: any) => item.sequence.asc(),
      ])
      .all();

    // 6. Fetch skills
    const postSkills = await this.prisma.client.orm.public.PostSkill
      .where((item: any) => item.postId.in(postIds))
      .all();

    const skillIds = [
      ...new Set(postSkills.map((item: any) => Number(item.skillId))),
    ];

    const skills = skillIds.length
      ? await this.prisma.client.orm.public.Skill
        .where((item: any) => item.id.in(skillIds))
        .all()
      : [];

    // 7. Fetch reactions and learning records
    const reactions = await this.prisma.client.orm.public.PostReaction
      .where((item: any) => item.postId.in(postIds))
      .all();

    const learningRecords = await this.prisma.client.orm.public.PostLearning
      .where((item: any) => item.postId.in(postIds))
      .all();

    // 8. Build post response using the existing Feed structure
    const buildPostFeedItem = (currentPost: any) => {
      const currentPostId = Number(currentPost.id);

      return {
        ...currentPost,

        user: {
          name:
            users.find(
              (item: any) =>
                Number(item.id) === Number(currentPost.userId),
            )?.name ?? null,

          avatarUrl:
            profiles.find(
              (item: any) =>
                Number(item.userId) === Number(currentPost.userId),
            )?.avatarUrl ?? null,
        },

        media: media.filter(
          (item: any) =>
            Number(item.postId) === currentPostId,
        ),

        skills: postSkills
          .filter(
            (item: any) =>
              Number(item.postId) === currentPostId,
          )
          .map((item: any) => {
            const skill = skills.find(
              (s: any) =>
                Number(s.id) === Number(item.skillId),
            );

            return skill
              ? {
                skillId: Number(skill.id),
                skillName: String(skill.name),
              }
              : null;
          })
          .filter(Boolean),

        reactionCounts: {
          APPRECIATE: reactions.filter(
            (item: any) =>
              Number(item.postId) === currentPostId &&
              item.reactionType === 'APPRECIATE',
          ).length,

          HELPFUL: reactions.filter(
            (item: any) =>
              Number(item.postId) === currentPostId &&
              item.reactionType === 'HELPFUL',
          ).length,
        },

        learningCount: learningRecords.filter(
          (item: any) =>
            Number(item.postId) === currentPostId,
        ).length,

        isLearned: learningRecords.some(
          (item: any) =>
            Number(item.postId) === currentPostId &&
            Number(item.userId) === userId,
        ),
      };
    };

    const feedItem = buildPostFeedItem(post);

    // 9. Attach Series details when applicable
    if (Number.isInteger(seriesId) && seriesId > 0) {
      const series = await this.prisma.client.orm.public.Series
        .where({ id: seriesId })
        .where((item: any) => item.deletedAt.isNull())
        .first();

      return {
        success: true,
        data: {
          ...feedItem,

          series: series
            ? {
              id: Number(series.id),
              name: series.name,
              description: series.description,
              coverImage: series.coverImage,
            }
            : null,

          seriesPosts: seriesPosts.map(
            (item: any) => buildPostFeedItem(item),
          ),

          totalSeriesPosts: seriesPosts.length,
        },
      };
    }

    return {
      success: true,
      data: feedItem,
    };
  }



  // =====================================
  // GET TRENDING POSTS
  // =====================================

  async getTrendingPosts() {

    // 1. Get all published and approved public posts
    const posts =
      await this.prisma.client.orm.public.Post
        .where({
          status: 'PUBLISHED',
          moderation_status: 'APPROVED',
          visibility: 'PUBLIC',
          deletedAt: null,
        })
        .all();

    if (posts.length === 0) {
      return {
        success: true,
        data: {
          mostAppreciated: [],
          mostLearned: [],
          mostHelpful: [],
        },
      };
    }

    const postIds = posts.map((post: any) => Number(post.id));

    const userIds = [
      ...new Set(posts.map((post: any) => Number(post.userId))),
    ];

    // 2. Fetch related data from database
    const [
      users,
      userProfiles,
      media,
      reactions,
      learningRecords,
      postSkills,
    ] = await Promise.all([

      this.prisma.client.orm.public.User
        .where((user: any) => user.id.in(userIds))
        .all(),

      this.prisma.client.orm.public.UserProfile
        .where((profile: any) => profile.userId.in(userIds))
        .all(),

      this.prisma.client.orm.public.PostMedia
        .where((item: any) => item.postId.in(postIds))
        .orderBy([
          (item) => item.position.asc(),
          (item) => item.sequence.asc(),
        ])
        .all(),

      this.prisma.client.orm.public.PostReaction
        .where((item: any) => item.postId.in(postIds))
        .all(),

      this.prisma.client.orm.public.PostLearning
        .where((item: any) => item.postId.in(postIds))
        .all(),

      this.prisma.client.orm.public.PostSkill
        .where((item: any) => item.postId.in(postIds))
        .all(),

    ]);

    // 3. Fetch skill details
    const skillIds = [
      ...new Set(postSkills.map((item: any) => Number(item.skillId))),
    ];

    // =====================================
    // 3.1 FETCH SERIES DETAILS
    // =====================================

    const seriesIds = [
      ...new Set(
        posts
          .filter((post: any) => post.seriesId !== null)
          .map((post: any) => Number(post.seriesId)),
      ),
    ];

    const seriesDetails = seriesIds.length > 0
      ? await this.prisma.client.orm.public.Series
        .where((series: any) => series.id.in(seriesIds))
        .all()
      : [];

    const skills = skillIds.length > 0
      ? await this.prisma.client.orm.public.Skill
        .where((skill: any) => skill.id.in(skillIds))
        .all()
      : [];

    // 4. Prepare post details with engagement counts
    const trendingData = posts.map((post: any) => {

      const postId = Number(post.id);
      const userId = Number(post.userId);

      const postReactions = reactions.filter(
        (item: any) => Number(item.postId) === postId,
      );

      const postLearningRecords = learningRecords.filter(
        (item: any) => Number(item.postId) === postId,
      );

      return {
        ...post,

        user: {
          name: users.find(
            (user: any) => Number(user.id) === userId,
          )?.name ?? null,

          avatarUrl: userProfiles.find(
            (profile: any) => Number(profile.userId) === userId,
          )?.avatarUrl ?? null,
        },

        media: media.filter(
          (item: any) => Number(item.postId) === postId,
        ),

        skills: postSkills
          .filter(
            (item: any) => Number(item.postId) === postId,
          )
          .map((postSkill: any) => {

            const skill = skills.find(
              (item: any) =>
                Number(item.id) === Number(postSkill.skillId),
            );

            return skill
              ? {
                skillId: Number(skill.id),
                skillName: String(skill.name),
              }
              : null;
          })
          .filter((skill: any) => skill !== null),

        reactionCounts: {
          APPRECIATE: postReactions.filter(
            (item: any) => item.reactionType === 'APPRECIATE',
          ).length,

          HELPFUL: postReactions.filter(
            (item: any) => item.reactionType === 'HELPFUL',
          ).length,
        },

        learningCount: postLearningRecords.length,
      };
    });

    // =====================================
    // 4.1 ATTACH SERIES POSTS
    // =====================================

    const trendingDataWithSeries = trendingData.map((post: any) => {

      // Normal post
      if (
        post.seriesId === null ||
        post.seriesId === undefined
      ) {
        return post;
      }

      const series = seriesDetails.find(
        (item: any) =>
          Number(item.id) === Number(post.seriesId),
      );

      const seriesPosts = trendingData
        .filter(
          (item: any) =>
            Number(item.seriesId) === Number(post.seriesId),
        )
        .sort((a: any, b: any) => {
          const timeDifference =
            Number(
              (a.createdAt as Temporal.Instant).epochMilliseconds,
            ) -
            Number(
              (b.createdAt as Temporal.Instant).epochMilliseconds,
            );

          return timeDifference !== 0
            ? timeDifference
            : Number(a.id) - Number(b.id);
        });

      return {
        ...post,

        series: series
          ? {
            id: Number(series.id),
            name: series.name,
            description: series.description,
            coverImage: series.coverImage,
          }
          : null,

        seriesPosts,

        totalSeriesPosts: seriesPosts.length,
      };
    });

    // 5. Most Appreciated
    const mostAppreciated = [...trendingDataWithSeries]
      .filter((post: any) => post.reactionCounts.APPRECIATE > 0)
      .sort(
        (a: any, b: any) =>
          b.reactionCounts.APPRECIATE -
          a.reactionCounts.APPRECIATE,
      )
      .slice(0, 10);

    // 6. Most Learned
    const mostLearned = [...trendingDataWithSeries]
      .filter((post: any) => post.learningCount > 0)
      .sort(
        (a: any, b: any) =>
          b.learningCount - a.learningCount,
      )
      .slice(0, 10);

    // 7. Most Helpful
    const mostHelpful = [...trendingDataWithSeries]
      .filter((post: any) => post.reactionCounts.HELPFUL > 0)
      .sort(
        (a: any, b: any) =>
          b.reactionCounts.HELPFUL -
          a.reactionCounts.HELPFUL,
      )
      .slice(0, 10);

    // 8. Return response
    return {
      success: true,

      data: {
        mostAppreciated,
        mostLearned,
        mostHelpful,
      },
    };
  }


  // =====================================
  // CREATE POST SHARE LINK
  // =====================================

  async createPostShareLink(
    postId: number,
    userId: number,
  ) {
    if (
      !Number.isInteger(postId) ||
      postId <= 0 ||
      !Number.isInteger(userId) ||
      userId <= 0
    ) {
      throw new BadRequestException('Invalid post or user ID');
    }

    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException(
        'Post not found or you are not the owner',
      );
    }

    if (
      post.status !== 'PUBLISHED' ||
      !post.publishedAt ||
      post.moderation_status !== 'APPROVED'
    ) {
      throw new BadRequestException(
        'Only published and approved posts can be shared',
      );
    }

    if (
      post.visibility !== 'PUBLIC' &&
      post.visibility !== 'CONNECTIONS'
    ) {
      throw new BadRequestException(
        'This post visibility does not support sharing',
      );
    }

    const frontendUrl = process.env.FRONTEND_URL?.replace(/\/+$/, '');

    if (!frontendUrl) {
      throw new InternalServerErrorException(
        'FRONTEND_URL is not configured',
      );
    }

    const token = this.encryptPostId(postId);

    const shareUrl = `${frontendUrl}/share/post/${token}`;

    return {
      success: true,
      message: 'Post share link generated successfully',
      shareUrl,
    };
  }

  // =====================================
  // GET POST USING SHARE TOKEN
  // =====================================

  async getSharedPost(token: string) {
    const decryptedPostId = this.decryptPostId(token);
    const postId = Number(decryptedPostId);

    if (
      !Number.isSafeInteger(postId) ||
      postId <= 0 ||
      String(postId) !== decryptedPostId
    ) {
      throw new BadRequestException('Invalid share link');
    }

    const post = await this.prisma.client.orm.public.Post
      .where({
        id: postId,
        deletedAt: null,
      })
      .first();

    if (!post) {
      throw new NotFoundException(
        'Shared post not found',
      );
    }

    // Share link does not bypass moderation or publishing rules.
    if (
      post.status !== 'PUBLISHED' ||
      !post.publishedAt ||
      post.moderation_status !== 'APPROVED'
    ) {
      throw new NotFoundException(
        'This post is not available for sharing',
      );
    }

    if (
      post.visibility !== 'PUBLIC' &&
      post.visibility !== 'CONNECTIONS'
    ) {
      throw new NotFoundException(
        'This post is not available',
      );
    }

    // Fetch post owner.
    const user = await this.prisma.client.orm.public.User
      .where({ id: post.userId })
      .first();

    const userProfile = await this.prisma.client.orm.public.UserProfile
      .where({ userId: post.userId })
      .first();

    // Fetch post media.
    const media = await this.prisma.client.orm.public.PostMedia
      .where({ postId })
      .orderBy([
        (item) => item.position.asc(),
        (item) => item.sequence.asc(),
      ])
      .all();

    // Fetch post skills.
    const postSkills = await this.prisma.client.orm.public.PostSkill
      .where({ postId })
      .all();

    const skillIds = [
      ...new Set(postSkills.map((item: any) => Number(item.skillId))),
    ];

    const skills = skillIds.length > 0
      ? await this.prisma.client.orm.public.Skill
        .where((skill: any) => skill.id.in(skillIds))
        .all()
      : [];

    // Fetch reactions and learning count.
    const reactions = await this.prisma.client.orm.public.PostReaction
      .where({ postId })
      .all();

    const learningRecords = await this.prisma.client.orm.public.PostLearning
      .where({ postId })
      .all();

    // =====================================
    // FETCH SERIES DETAILS
    // =====================================

    const series = post.seriesId
      ? await this.prisma.client.orm.public.Series
        .where({
          id: Number(post.seriesId),
          deletedAt: null,
        })
        .first()
      : null;

    // =====================================
    // FETCH OTHER PUBLISHED SERIES POSTS
    // =====================================

    const seriesPosts = post.seriesId
      ? await this.prisma.client.orm.public.Post
        .where({
          seriesId: Number(post.seriesId),
          userId: post.userId,
          deletedAt: null,
          status: 'PUBLISHED',
          moderation_status: 'APPROVED',
        })
        .where((item: any) =>
          item.visibility.eq('PUBLIC').or(
            item.visibility.eq('CONNECTIONS'),
          ),
        )
        .orderBy([
          (item) => item.createdAt.asc(),
          (item) => item.id.asc(),
        ])
        .all()
      : [];

    const seriesPostIds = seriesPosts.map(
      (item: any) => Number(item.id),
    );

    const seriesMedia = seriesPostIds.length > 0
      ? await this.prisma.client.orm.public.PostMedia
        .where((item: any) => item.postId.in(seriesPostIds))
        .orderBy([
          (item) => item.position.asc(),
          (item) => item.sequence.asc(),
        ])
        .all()
      : [];

    return {
      success: true,
      message: 'Shared post fetched successfully',
      data: {
        ...post,

        user: {
          name: user?.name ?? null,
          avatarUrl: userProfile?.avatarUrl ?? null,
        },

        media,

        skills: postSkills
          .map((postSkill: any) => {
            const skill = skills.find(
              (item: any) =>
                Number(item.id) === Number(postSkill.skillId),
            );

            return skill
              ? {
                skillId: Number(skill.id),
                skillName: String(skill.name),
              }
              : null;
          })
          .filter((skill) => skill !== null),

        reactionCounts: {
          APPRECIATE: reactions.filter(
            (item) => item.reactionType === 'APPRECIATE',
          ).length,

          HELPFUL: reactions.filter(
            (item) => item.reactionType === 'HELPFUL',
          ).length,
        },

        learningCount: learningRecords.length,

        ...(series
          ? {
            series: {
              id: Number(series.id),
              name: series.name,
              description: series.description,
              coverImage: series.coverImage,
            },

            seriesPosts: seriesPosts.map((item: any) => ({
              ...item,
              media: seriesMedia.filter(
                (mediaItem: any) =>
                  Number(mediaItem.postId) === Number(item.id),
              ),
            })),

            totalSeriesPosts: seriesPosts.length,
          }
          : {}),

      },
    };
  }


}
