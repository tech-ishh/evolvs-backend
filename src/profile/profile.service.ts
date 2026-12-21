
import {
  Injectable,
  Inject,
  ConflictException,
  NotFoundException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

import { v2 as cloudinary } from 'cloudinary';


import { PrismaService } from '../prisma/prisma.service';
import { CreateProfileDto } from './dto/create-profile.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,

    @Inject('CLOUDINARY')
    private readonly cloudinaryClient: typeof cloudinary,
  ) { }

  private async validateAvatarImage(file: {
    buffer: Buffer;
    mimetype: string;
    size: number;
  }): Promise<void> {
    const allowedMimeTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/avif',
      'image/heic',
      'image/heif',
    ];

    if (!file?.buffer) {
      throw new BadRequestException('Image file is required');
    }

    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Only JPEG, PNG, WEBP, GIF, AVIF, HEIC and HEIF images are allowed',
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new BadRequestException('Image size must not exceed 5 MB');
    }

    // Verify actual file content using Magic Bytes
    const { fileTypeFromBuffer } = await import('file-type');
    const detectedFile = await fileTypeFromBuffer(file.buffer);

    if (!detectedFile || !allowedMimeTypes.includes(detectedFile.mime)) {
      throw new BadRequestException('Invalid image file content');
    }

    if (detectedFile.mime !== file.mimetype) {
      throw new BadRequestException('Image MIME type does not match file content');
    }
  }

  // =====================================
  // CREATE PROFILE
  // =====================================


  async createProfile(
    userId: number,
    dto: CreateProfileDto,
    file?: {
      buffer: Buffer;
      mimetype: string;
      size: number;
    },
  ) {
    const username = dto.username.trim().toLowerCase();

    const existingProfile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (existingProfile) {
      throw new ConflictException('User profile already exists');
    }

    const existingUsername =
      await this.prisma.client.orm.public.UserProfile
        .where({ username })
        .first();

    if (existingUsername) {
      throw new ConflictException('Username already exists');
    }

    // Validate identity types
    for (const identityTypeId of dto.identityTypeIds) {
      const identityType =
        await this.prisma.client.orm.public.IdentityType
          .where({
            id: identityTypeId,
            isActive: true,
          })
          .first();

      if (!identityType) {
        throw new NotFoundException(
          `Identity type ${identityTypeId} not found`,
        );
      }
    }

    let avatarUrl: string | null = null;

    if (file?.buffer) {
      // Validate avatar image using common validation function
      await this.validateAvatarImage(file);

      // Upload avatar to Cloudinary
      avatarUrl = await new Promise<string>(
        (resolve, reject) => {
          const stream =
            this.cloudinaryClient.uploader.upload_stream(
              {
                folder: 'evolv/avatars',
                public_id: `user_${userId}_${Date.now()}`,
                resource_type: 'image',
              },
              (error, result) => {
                if (error) {
                  reject(error);
                  return;
                }

                if (!result?.secure_url) {
                  reject(
                    new Error(
                      'Cloudinary returned no secure URL',
                    ),
                  );
                  return;
                }

                resolve(result.secure_url);
              },
            );

          stream.end(file.buffer);
        },
      ).catch((error) => {
        console.error(
          'Cloudinary upload failed:',
          error?.message ?? error,
        );

        console.error(
          'Cloudinary error details:',
          JSON.stringify({
            name: error?.name,
            message: error?.message,
            http_code: error?.http_code,
          }),
        );

        throw new InternalServerErrorException(
          'Failed to upload avatar to Cloudinary',
        );
      });
    }

    // Save profile with Cloudinary URL
    const profile =
      await this.prisma.client.orm.public.UserProfile.create({
        userId,
        username,
        avatarUrl,
        countryCode: dto.countryCode,
        ageRange: dto.ageRange,
        bio: dto.bio,
        gender: dto.gender ?? null,
      });

    // Save identities
    const identities = [];

    for (const identityTypeId of dto.identityTypeIds) {
      const identity =
        await this.prisma.client.orm.public.UserIdentity.create({
          userId,
          identityTypeId,
          isPrimary:
            identityTypeId === dto.primaryIdentityTypeId,
        });

      const identityType =
        await this.prisma.client.orm.public.IdentityType
          .where({ id: identityTypeId })
          .first();

      identities.push({
        ...identity,
        identityType,
      });
    }

    return {
      success: true,
      message: 'Profile created successfully',
      profile,
      identities,
    };
  }


  // =====================================
  // GET PROFILE + IDENTITIES
  // =====================================

  async getProfile(userId: number) {
    // 1. Get User Profile
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      return null;
    }

    // 2. Get User Details
    const user =
      await this.prisma.client.orm.public.User
        .where({ id: userId })
        .first();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // 3. Get User Identities
    const userIdentities =
      await this.prisma.client.orm.public.UserIdentity
        .where({ userId })
        .all();

    const identities = [];

    for (const identity of userIdentities) {
      const identityType =
        await this.prisma.client.orm.public.IdentityType
          .where({ id: identity.identityTypeId })
          .first();

      identities.push({
        ...identity,
        identityType,
      });
    }

    // 4. Final Response
    return {
      fullName: user.name,
      profile,
      identities,
    };
  }



  // =====================================
  // UPLOAD AVATAR
  // =====================================

  async uploadAvatar(
    userId: number,
    file: {
      buffer: Buffer;
      mimetype: string;
      size: number;
    },
  ) {
    if (!file) {
      throw new BadRequestException(
        'Please select an image to upload',
      );
    }

    await this.validateAvatarImage(file);

    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      throw new NotFoundException(
        'Create your profile before uploading an avatar',
      );
    }

    if (!file.buffer) {
      throw new BadRequestException(
        'Image buffer is missing. Configure Multer memoryStorage.',
      );
    }

    let result: any;

    try {
      result = await new Promise<any>(
        (resolve, reject) => {
          const stream =
            this.cloudinaryClient.uploader.upload_stream(
              {
                folder: 'evolv/avatars',
                public_id: `user_${userId}_${Date.now()}`,
                resource_type: 'image',
              },
              (error, uploadResult) => {
                if (error) {
                  reject(error);
                  return;
                }

                if (!uploadResult) {
                  reject(
                    new Error(
                      'Cloudinary returned no upload result',
                    ),
                  );
                  return;
                }

                resolve(uploadResult);
              },
            );

          stream.end(file.buffer);
        },
      );
    } catch (error) {
      console.error('Cloudinary upload failed:', error);

      throw new InternalServerErrorException(
        'Failed to upload avatar',
      );
    }

    try {
      const updatedProfile =
        await this.prisma.client.orm.public.UserProfile
          .where({ userId })
          .update({
            avatarUrl: result.secure_url,
          });

      if (!updatedProfile) {
        throw new Error(
          'Profile avatar could not be updated',
        );
      }

      return {
        success: true,
        message: 'Avatar uploaded successfully',
        avatarUrl: updatedProfile.avatarUrl,
        profile: updatedProfile,
      };
    } catch (error) {
      console.error(
        'Failed to save avatar URL:',
        error,
      );

      throw new InternalServerErrorException(
        'Image uploaded, but failed to save avatar URL',
      );
    }
  }

  // =====================================
  // DELETE AVATAR
  // =====================================

  async clearAvatar(userId: number) {
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      throw new NotFoundException(
        'User profile not found',
      );
    }

    // Check whether avatar already exists
    if (!profile.avatarUrl) {
      return {
        success: true,
        message: 'Avatar is already removed',
        avatarUrl: null,
      };
    }

    // Clear avatar URL
    const updatedProfile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .update({
          avatarUrl: null,
        });

    if (!updatedProfile) {
      throw new InternalServerErrorException(
        'Failed to remove avatar',
      );
    }

    return {
      success: true,
      message: 'Avatar removed successfully',
      avatarUrl: null,
    };
  }

  // =====================================
  // UPDATE PROFILE
  // =====================================

  async updateProfile(
    userId: number,
    dto: UpdateProfileDto,
  ) {
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      throw new NotFoundException(
        'User profile not found',
      );
    }

    // =====================================
    // FULL NAME UPDATE (USER TABLE)
    // =====================================

    if (dto.name !== undefined) {
      await this.prisma.client.orm.public.User
        .where({ id: userId })
        .update({
          name: dto.name.trim(),
        });
    }

    // =====================================
    // PROFILE UPDATE (USER PROFILE TABLE)
    // =====================================

    const updateData: any = {};

    if (dto.username !== undefined) {
      const username =
        dto.username.trim().toLowerCase();

      const existingUsername =
        await this.prisma.client.orm.public.UserProfile
          .where({ username })
          .first();

      if (
        existingUsername &&
        existingUsername.userId !== userId
      ) {
        throw new ConflictException(
          'Username already exists',
        );
      }

      updateData.username = username;
    }

    if (dto.avatarUrl !== undefined) {
      updateData.avatarUrl = dto.avatarUrl;
    }

    if (dto.countryCode !== undefined) {
      updateData.countryCode = dto.countryCode;
    }

    if (dto.ageRange !== undefined) {
      updateData.ageRange = dto.ageRange;
    }

    let updatedProfile = profile;

    if (Object.keys(updateData).length > 0) {
      const result =
        await this.prisma.client.orm.public.UserProfile
          .where({ userId })
          .update(updateData);

      if (result) {
        updatedProfile = result;
      }
    }

    // =====================================
    // IDENTITY TYPES UPDATE
    // =====================================

    if (dto.identityTypeIds !== undefined) {
      if (
        dto.primaryIdentityTypeId !== undefined &&
        !dto.identityTypeIds.includes(
          dto.primaryIdentityTypeId,
        )
      ) {
        throw new BadRequestException(
          'Primary identity must be included in identityTypeIds',
        );
      }

      for (const identityTypeId of dto.identityTypeIds) {
        const identityType =
          await this.prisma.client.orm.public.IdentityType
            .where({
              id: identityTypeId,
              isActive: true,
            })
            .first();

        if (!identityType) {
          throw new NotFoundException(
            `Identity type ${identityTypeId} not found`,
          );
        }
      }

      const oldIdentities =
        await this.prisma.client.orm.public.UserIdentity
          .where({ userId })
          .all();

      for (const identity of oldIdentities) {
        await this.prisma.client.orm.public.UserIdentity
          .where({
            id: identity.id,
            userId,
          })
          .delete();
      }

      for (const identityTypeId of dto.identityTypeIds) {
        await this.prisma.client.orm.public.UserIdentity.create({
          userId,
          identityTypeId,
          isPrimary:
            identityTypeId === dto.primaryIdentityTypeId,
        });
      }
    }

    // =====================================
    // GET UPDATED USER NAME
    // =====================================

    const updatedUser =
      await this.prisma.client.orm.public.User
        .where({ id: userId })
        .first();

    // =====================================
    // GET USER IDENTITIES
    // =====================================

    const userIdentities =
      await this.prisma.client.orm.public.UserIdentity
        .where({ userId })
        .all();

    const identities = [];

    for (const identity of userIdentities) {
      const identityType =
        await this.prisma.client.orm.public.IdentityType
          .where({ id: identity.identityTypeId })
          .first();

      identities.push({
        ...identity,
        identityType,
      });
    }

    // =====================================
    // FINAL RESPONSE
    // =====================================

    return {
      fullName: updatedUser?.name ?? null,
      profile: updatedProfile,
      identities,
    };
  }


  // =====================================
  // DELETE PROFILE
  // =====================================

  async deleteProfile(userId: number) {
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      throw new NotFoundException(
        'User profile not found',
      );
    }

    return this.prisma.client.orm.public.UserProfile
      .where({ userId })
      .delete();
  }

  // =====================================
  // ADD / UPDATE BIO
  // =====================================

  async updateBio(
    userId: number,
    bio?: string,
  ) {
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      throw new NotFoundException(
        'User profile not found',
      );
    }

    await this.prisma.client.orm.public.UserProfile
      .where({ userId })
      .update({
        bio: bio ?? null,
      });

    return {
      bio: bio ?? null,
    };
  }

  // =====================================
  // GET BIO
  // =====================================

  async getBio(userId: number) {
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      throw new NotFoundException(
        'User profile not found',
      );
    }

    return {
      bio: profile.bio,
    };
  }

  // =====================================
  // GET PUBLIC PROFILE
  // NO AUTHENTICATION REQUIRED
  // =====================================


  async getPublicProfile(username: string) {
    const normalizedUsername = username.trim().toLowerCase();

    // 1. Find profile
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ username: normalizedUsername })
        .first();

    if (!profile) {
      throw new NotFoundException('Profile not found');
    }

    const userId = Number(profile.userId);

    // 2. Find user
    const user =
      await this.prisma.client.orm.public.User
        .where({ id: userId })
        .first();

    if (!user) {
      throw new NotFoundException('Profile not found');
    }

    // 3. Fetch skills, posts, connections and identities
    const [
      userSkills,
      userPosts,
      sentConnections,
      receivedConnections,
      userIdentities,
    ] = await Promise.all([
      this.prisma.client.orm.public.UserSkill
        .where({ userId })
        .all(),

      this.prisma.client.orm.public.Post
        .where({ userId })
        .all(),

      this.prisma.client.orm.public.Connection
        .where({
          requesterId: userId,
          status: 'ACCEPTED',
        })
        .all(),

      this.prisma.client.orm.public.Connection
        .where({
          receiverId: userId,
          status: 'ACCEPTED',
        })
        .all(),

      this.prisma.client.orm.public.UserIdentity
        .where({ userId })
        .all(),
    ]);

    // 4. Count unique skills
    const totalSkills = new Set(
      userSkills.map((skill) => Number(skill.skillId)),
    ).size;

    // 5. Count only published, public and approved posts
    const totalPosts = userPosts.filter(
      (post) =>
        post.status === 'PUBLISHED' &&
        post.visibility === 'PUBLIC' &&
        post.moderation_status === 'APPROVED' &&
        post.deletedAt === null,
    ).length;

    // 6. Count accepted connections
    const totalConnections =
      sentConnections.length + receivedConnections.length;

    // 7. Fetch identity details
    const identities = [];

    for (const identity of userIdentities) {
      const identityType =
        await this.prisma.client.orm.public.IdentityType
          .where({ id: identity.identityTypeId })
          .first();

      if (identityType) {
        identities.push({
          id: identityType.id,
          name: identityType.name,
          slug: identityType.slug,
          isPrimary: identity.isPrimary,
        });
      }
    }

    // 8. Return public profile
    return {
      success: true,
      message: 'Public profile fetched successfully',

      profile: {
        username: profile.username,
        fullName: user.name,
        avatarUrl: profile.avatarUrl,
        countryCode: profile.countryCode,
        bio: profile.bio,
      },

      statistics: {
        totalSkills,
        totalPosts,
        totalConnections,
      },

      identities,
    };
  }


  // =====================================
  // GET COMPLETE PROFILE
  // =====================================

  async getCompleteProfile(userId: number) {
    const profile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    if (!profile) {
      throw new NotFoundException(
        'User profile not found',
      );
    }

    const userIdentities =
      await this.prisma.client.orm.public.UserIdentity
        .where({ userId })
        .all();

    const identities = [];

    for (const identity of userIdentities) {
      const identityType =
        await this.prisma.client.orm.public.IdentityType
          .where({ id: identity.identityTypeId })
          .first();

      identities.push({
        ...identity,
        identityType,
      });
    }

    const curiosities =
      await this.prisma.client.orm.public.UserCuriosity
        .where({ userId })
        .all();

    const skills =
      await this.prisma.client.orm.public.UserSkill
        .where({ userId })
        .all();

    return {
      profile,
      identities,
      curiosities,
      skills,
    };
  }


  async getCompleteProfileByUserId(userId: number) {
    if (!Number.isInteger(userId) || userId <= 0) {
      throw new BadRequestException('Valid user ID is required');
    }

    // 1. Check whether user exists
    const user =
      await this.prisma.client.orm.public.User
        .where({ id: userId })
        .first();

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // 2. Get user profile (may not exist)
    const existingProfile =
      await this.prisma.client.orm.public.UserProfile
        .where({ userId })
        .first();

    // 3. Get identities
    const userIdentities =
      await this.prisma.client.orm.public.UserIdentity
        .where({ userId })
        .all();

    const identities = [];

    for (const identity of userIdentities) {
      const identityType =
        await this.prisma.client.orm.public.IdentityType
          .where({ id: identity.identityTypeId })
          .first();

      identities.push({
        ...identity,
        identityType,
      });
    }

    // 4. Get curiosities
    const curiosities =
      await this.prisma.client.orm.public.UserCuriosity
        .where({ userId })
        .all();

    // 5. Get skills
    const skills =
      await this.prisma.client.orm.public.UserSkill
        .where({ userId })
        .all();

    // 6. Get accepted connections
    const sentConnections =
      await this.prisma.client.orm.public.Connection
        .where({
          requesterId: userId,
          status: 'ACCEPTED',
        })
        .all();

    const receivedConnections =
      await this.prisma.client.orm.public.Connection
        .where({
          receiverId: userId,
          status: 'ACCEPTED',
        })
        .all();

    const connectionCount =
      sentConnections.length + receivedConnections.length;

    // 7. Fallback profile when profile does not exist
    const profile = existingProfile ?? {
      userId,
      username: null,
      avatarUrl: null,
      countryCode: null,
      ageRange: null,
      bio: null,
    };

    return {
      profile,
      profileExists: !!existingProfile,
      identities,
      curiosities,
      skills,
      connectionCount,
    };
  }



  async searchUsers(
    currentUserId: number,
    search: string,
    type: string,
  ) {
    const term = String(search ?? '').trim().toLowerCase();

    if (!term) {
      throw new BadRequestException('Search query is required');
    }

    const normalizedTerm = term.startsWith('@')
      ? term.slice(1)
      : term;

    if (!normalizedTerm) {
      throw new BadRequestException('Search query is required');
    }

    // Fetch all search data
    const [users, profiles, posts, series, skills] =
      await Promise.all([
        this.prisma.client.orm.public.User.all(),
        this.prisma.client.orm.public.UserProfile.all(),
        this.prisma.client.orm.public.Post.all(),
        this.prisma.client.orm.public.Series.all(),
        this.prisma.client.orm.public.Skill.all(),
      ]);

    // =====================================
    // 1. SEARCH USERS
    // =====================================

    const profileByUserId = new Map(
      profiles.map((profile) => [
        Number(profile.userId),
        profile,
      ]),
    );

    const userResults = [];

    for (const user of users) {
      const userId = Number(user.id);

      // Exclude logged-in user (existing behavior)
      if (userId === Number(currentUserId)) {
        continue;
      }

      const profile = profileByUserId.get(userId);

      if (!profile) {
        continue;
      }

      const fullName = String(user.name ?? '');
      const username = String(profile.username ?? '');
      const email = String(user.email ?? '');

      const nameLower = fullName.toLowerCase();
      const usernameLower = username.toLowerCase();

      if (
        !nameLower.includes(term) &&
        !usernameLower.includes(normalizedTerm) &&
        !email.toLowerCase().includes(term)
      ) {
        continue;
      }

      userResults.push({
        userId,
        fullName,
        username,
        avatarUrl: profile.avatarUrl ?? null,
      });
    }

    // =====================================
    // 2. SEARCH POSTS
    // =====================================

    const postResults = posts
      .filter((post) => {
        const caption = String(post.caption ?? '').toLowerCase();

        return (
          caption.includes(term) &&
          post.status === 'PUBLISHED' &&
          post.visibility === 'PUBLIC' &&
          post.moderation_status === 'APPROVED' &&
          post.deletedAt === null
        );
      })
      .map((post) => ({
        postId: post.id,
        userId: post.userId,
        caption: post.caption,
        postType: post.postType,
        postKind: post.postKind,
        createdAt: post.createdAt,
        seriesId: post.seriesId,
      }));

    // =====================================
    // 3. SEARCH SERIES
    // =====================================

    const seriesResults = series
      .filter((item) => {
        const name = String(item.name ?? '').toLowerCase();
        const description = String(
          item.description ?? '',
        ).toLowerCase();

        return (
          item.deletedAt === null &&
          (
            name.includes(term) ||
            description.includes(term)
          )
        );
      })
      .map((item) => ({
        seriesId: item.id,
        userId: item.userId,
        name: item.name,
        description: item.description,
        coverImage: item.coverImage,
        createdAt: item.createdAt,
      }));

    // =====================================
    // 4. SEARCH SKILLS
    // =====================================

    const skillResults = skills
      .filter((skill) => {
        const name = String(skill.name ?? '').toLowerCase();

        return (
          skill.isActive === true &&
          name.includes(term)
        );
      })
      .map((skill) => ({
        skillId: skill.id,
        name: skill.name,
        slug: skill.slug,
        description: skill.description,
        categoryId: skill.categoryId,
      }));

    // =====================================
    // FINAL RESPONSE
    // =====================================

    return {
      success: true,
      message: 'Global search completed successfully',

      data: {
        users: {
          count: userResults.length,
          results: userResults,
        },

        posts: {
          count: postResults.length,
          results: postResults,
        },

        series: {
          count: seriesResults.length,
          results: seriesResults,
        },

        skills: {
          count: skillResults.length,
          results: skillResults,
        },
      },

      totalResults:
        userResults.length +
        postResults.length +
        seriesResults.length +
        skillResults.length,
    };
  }


}
