import {
    Injectable,
    BadRequestException,
    NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

import { UpdateUserIdentityDto } from './dto/update-user-identity.dto';

@Injectable()
export class IdentityService {
    constructor(
        private readonly prisma: PrismaService,
    ) { }


    // =====================================
    // GET ALL IDENTITY TYPES
    // =====================================

    async getIdentityTypes() {
        return this.prisma.client.orm.public.IdentityType
            .where({
                isActive: true,
            })
            .all();
    }


    // =====================================
    // CREATE USER IDENTITIES
    // =====================================

    async createUserIdentities(
        userId: number,
        identityTypeIds: number[],
        primaryIdentityTypeId?: number,
    ) {
        const identities = [];

        for (const identityTypeId of identityTypeIds) {

            // Check IdentityType exists
            const identityType =
                await this.prisma.client.orm.public.IdentityType
                    .where({
                        id: identityTypeId,
                        isActive: true,
                    })
                    .first();

            if (!identityType) {
                throw new Error(
                    `Identity type ${identityTypeId} not found`,
                );
            }

            // Check if user already has this identity
            const existingIdentity =
                await this.prisma.client.orm.public.UserIdentity
                    .where({
                        userId,
                        identityTypeId,
                    })
                    .first();

            let identity;

            if (existingIdentity) {
                // Already exists → update primary status
                identity =
                    await this.prisma.client.orm.public.UserIdentity
                        .where({
                            id: existingIdentity.id,
                            userId,
                        })
                        .update({
                            isPrimary:
                                identityTypeId === primaryIdentityTypeId,
                        });
            } else {
                // Doesn't exist → create
                identity =
                    await this.prisma.client.orm.public.UserIdentity
                        .create({
                            userId,
                            identityTypeId,
                            isPrimary:
                                identityTypeId === primaryIdentityTypeId,
                        });
            }

            identities.push({
                ...identity,
                identityType,
            });
        }

        return identities;
    }

    // =====================================
    // GET CURRENT USER IDENTITIES
    // =====================================

    async getUserIdentities(userId: number) {

        const userIdentities =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    userId,
                })
                .all();

        const identities = [];

        for (const identity of userIdentities) {

            const identityType =
                await this.prisma.client.orm.public.IdentityType
                    .where({
                        id: identity.identityTypeId,
                    })
                    .first();

            identities.push({
                ...identity,
                identityType,
            });
        }

        return identities;
    }


    // =====================================
    // UPDATE USER IDENTITY
    // =====================================

    async updateUserIdentity(
        userId: number,
        userIdentityId: number,
        dto: UpdateUserIdentityDto,
    ) {
        console.log('🔍 JWT userId:', userId);
        console.log('🔍 URL userIdentityId:', userIdentityId);
        console.log('🔍 DTO:', dto);

        const identity =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    id: userIdentityId,
                    userId,
                })
                .first();

        console.log('📦 Found identity:', identity);

        if (!identity) {
            throw new Error('User identity not found');
        }

        const updatedIdentity =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    id: userIdentityId,
                    userId,
                })
                .update({
                    isPrimary: dto.isPrimary,
                });

        const identityType =
            await this.prisma.client.orm.public.IdentityType
                .where({
                    id: identity.identityTypeId,
                })
                .first();

        return {
            ...updatedIdentity,
            identityType,
        };
    }


    // =====================================
    // DELETE USER IDENTITY
    // =====================================

    async deleteUserIdentity(
        userId: number,
        userIdentityId: number,
    ) {

        const identity =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    id: userIdentityId,
                    userId,
                })
                .first();

        if (!identity) {
            throw new Error('User identity not found');
        }


        const identityType =
            await this.prisma.client.orm.public.IdentityType
                .where({
                    id: identity.identityTypeId,
                })
                .first();


        await this.prisma.client.orm.public.UserIdentity
            .where({
                id: userIdentityId,
                userId,
            })
            .delete();


        return {
            message: 'User identity deleted successfully',
            identity: {
                ...identity,
                identityType,
            },
        };
    }


    async selectUserCollege(userId: number, collegeSourceId: string) {

        // 1. Validate College Source ID
        if (!collegeSourceId || !collegeSourceId.trim()) {
            throw new BadRequestException('College source ID is required');
        }

        // 2. Find College using sourceId
        const college = await this.prisma.client.orm.public.College
            .where({
                sourceId: collegeSourceId.trim(),
                isActive: true,
            })
            .first();

        if (!college) {
            throw new NotFoundException('College not found');
        }

        // 3. Find Student identity type
        const studentIdentityType =
            await this.prisma.client.orm.public.IdentityType
                .where({
                    slug: 'student',
                    isActive: true,
                })
                .first();

        if (!studentIdentityType) {
            throw new NotFoundException('Student identity type not found');
        }

        // 4. Check existing Student identity
        const existingIdentity =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    userId,
                    identityTypeId: studentIdentityType.id,
                })
                .first();

        // 5. Update or Create Student identity using College UUID
        if (existingIdentity) {
            return await this.prisma.client.orm.public.UserIdentity
                .where({
                    id: existingIdentity.id,
                    userId,
                })
                .update({
                    collegeId: college.id,
                });
        }

        return await this.prisma.client.orm.public.UserIdentity.create({
            userId,
            identityTypeId: studentIdentityType.id,
            collegeId: college.id,
            isPrimary: false,
        });
    }

    // =====================================
    // GET USER COLLEGE
    // =====================================

    async getUserCollege(userId: number) {
        // 1. Find Student identity type
        const studentIdentityType =
            await this.prisma.client.orm.public.IdentityType
                .where({
                    slug: 'student',
                    isActive: true,
                })
                .first();

        if (!studentIdentityType) {
            throw new Error('Student identity type not found');
        }

        // 2. Find user's Student identity
        const userIdentity =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    userId,
                    identityTypeId: studentIdentityType.id,
                })
                .first();

        if (!userIdentity || !userIdentity.collegeId) {
            return {
                message: 'No college selected',
                college: null,
            };
        }

        // 3. Get selected College
        const college =
            await this.prisma.client.orm.public.College
                .where({
                    id: userIdentity.collegeId,
                })
                .first();

        return {
            college,
        };
    }

    // select user school 

    async selectUserSchool(
        userId: number,
        schoolSlug: string,
    ) {
        // 1. Validate School Slug
        if (!schoolSlug || !schoolSlug.trim()) {
            throw new BadRequestException(
                'School slug is required',
            );
        }

        // 2. Find School using slug
        const school = await this.prisma.client.orm.public.School
            .where({
                slug: schoolSlug.trim(),
                isActive: true,
            })
            .first();

        if (!school) {
            throw new NotFoundException('School not found');
        }

        // 3. Find Student identity type
        const studentIdentityType =
            await this.prisma.client.orm.public.IdentityType
                .where({
                    slug: 'student',
                    isActive: true,
                })
                .first();

        if (!studentIdentityType) {
            throw new NotFoundException(
                'Student identity type not found',
            );
        }

        // 4. Check existing Student identity
        const existingIdentity =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    userId,
                    identityTypeId: studentIdentityType.id,
                })
                .first();

        let userIdentity;

        // 5. Update or Create Student identity
        if (existingIdentity) {
            userIdentity =
                await this.prisma.client.orm.public.UserIdentity
                    .where({
                        id: existingIdentity.id,
                        userId,
                    })
                    .update({
                        schoolId: school.id,
                    });
        } else {
            userIdentity =
                await this.prisma.client.orm.public.UserIdentity
                    .create({
                        userId,
                        identityTypeId: studentIdentityType.id,
                        schoolId: school.id,
                        isPrimary: false,
                    });
        }

        // 6. Return Identity with School details
        return {
            success: true,
            message: 'School selected successfully',
            identity: userIdentity,
            school,
        };
    }


    // =====================================
    // GET USER SCHOOL
    // =====================================

    async getUserSchool(userId: number) {

        // 1. Find Student identity type
        const studentIdentityType =
            await this.prisma.client.orm.public.IdentityType
                .where({
                    slug: 'student',
                    isActive: true,
                })
                .first();

        if (!studentIdentityType) {
            throw new NotFoundException(
                'Student identity type not found',
            );
        }

        // 2. Find user's Student identity
        const userIdentity =
            await this.prisma.client.orm.public.UserIdentity
                .where({
                    userId,
                    identityTypeId: studentIdentityType.id,
                })
                .first();

        if (!userIdentity || !userIdentity.schoolId) {
            return {
                message: 'No school selected',
                school: null,
            };
        }

        // 3. Get selected School using UUID
        const school =
            await this.prisma.client.orm.public.School
                .where({
                    id: userIdentity.schoolId,
                })
                .first();

        return {
            school,
        };
    }


}