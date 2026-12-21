import { Injectable, BadRequestException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

import { CreateUserCuriosityDto } from './dto/create-user-curiosity.dto';

import { UpdateUserCuriosityDto } from './dto/update-user-curiosity.dto';

import { CreateUserSkillDto } from './dto/create-user-skill.dto';

import { UpdateUserSkillDto } from './dto/update-user-skill.dto';

@Injectable()
export class SkillService {
    constructor(
        private readonly prisma: PrismaService,
    ) { }

    // =====================================
    // GET ALL SKILL CATEGORIES
    // =====================================

    async getSkillCategories() {
        return this.prisma.client.orm.public.SkillCategory
            .where({
                isActive: true,
            })
            .all();
    }

    // =====================================
    // GET SKILLS BY CATEGORY
    // =====================================

    async getSkillsByCategory(categoryId: number) {
        return this.prisma.client.orm.public.Skill
            .where({
                categoryId,
                isActive: true,
            })
            .all();
    }

    // =====================================
    // CREATE USER CURIOSITY
    // =====================================

    async createUserCuriosity(
        userId: number,
        dto: CreateUserCuriosityDto,
    ) {
        const curiosities = [];

        for (const skillId of dto.skillIds) {

            // Check whether this curiosity already exists
            const existing =
                await this.prisma.client.orm.public.UserCuriosity
                    .where({
                        userId,
                        skillId,
                    })
                    .first();

            let curiosity;

            if (existing) {
                // Already exists → return existing record
                curiosity = existing;
            } else {
                // Doesn't exist → create new record
                curiosity =
                    await this.prisma.client.orm.public.UserCuriosity.create({
                        userId,
                        skillId,
                    });
            }

            curiosities.push(curiosity);
        }

        return curiosities;
    }

    // =====================================
    // GET USER CURIOSITY
    // =====================================

    async getUserCuriosity(userId: number) {
        return this.prisma.client.orm.public.UserCuriosity
            .where({
                userId,
            })
            .all();
    }

    // =====================================
    // UPDATE USER CURIOSITY
    // =====================================

    async updateUserCuriosity(
        userId: number,
        dto: UpdateUserCuriosityDto,
    ) {
        if (!Array.isArray(dto.skillIds)) {
            throw new Error('skillIds must be an array');
        }

        // Remove duplicate skill IDs
        const requestedSkillIds = [
            ...new Set(dto.skillIds.map(Number)),
        ];

        // Get existing curiosity records
        const existingCuriosities =
            await this.prisma.client.orm.public.UserCuriosity
                .where({ userId })
                .all();

        const existingSkillIds = existingCuriosities.map(
            (item) => item.skillId,
        );

        // Find records which user has removed
        const recordsToDelete = existingCuriosities.filter(
            (item) => !requestedSkillIds.includes(Number(item.skillId)),
        );

        // Delete removed records individually
        for (const item of recordsToDelete) {
            await this.prisma.client.orm.public.UserCuriosity
                .where({
                    id: item.id,
                    userId,
                })
                .delete();
        }

        // Create only newly selected skills
        const createdCuriosities = [];

        for (const skillId of requestedSkillIds) {
            if (!existingSkillIds.includes(skillId)) {
                const curiosity =
                    await this.prisma.client.orm.public.UserCuriosity.create({
                        userId,
                        skillId,
                    });

                createdCuriosities.push(curiosity);
            }
        }

        // Return latest data
        const updatedCuriosities =
            await this.prisma.client.orm.public.UserCuriosity
                .where({ userId })
                .all();

        return {
            success: true,
            message: 'User curiosity updated successfully',
            data: updatedCuriosities,
        };
    }

    // =====================================
    // DELETE USER CURIOSITY
    // =====================================

    async deleteUserCuriosity(
        userId: number,
        skillId: number,
    ) {
        // Find curiosity using userId + skillId
        const curiosity =
            await this.prisma.client.orm.public.UserCuriosity
                .where({
                    userId,
                    skillId,
                })
                .first();

        // If already deleted, return success
        if (!curiosity) {
            return {
                success: true,
                message: 'Curiosity already removed',
                skillId,
            };
        }

        // Delete actual UserCuriosity record internally
        await this.prisma.client.orm.public.UserCuriosity
            .where({
                id: curiosity.id,
                userId,
            })
            .delete();

        return {
            success: true,
            message: 'Curiosity deleted successfully',
            skillId,
        };
    }
    // =====================================
    // CREATE USER SKILLS
    // =====================================

    async createUserSkills(
        userId: number,
        dto: CreateUserSkillDto,
    ) {
        const skills = [];

        for (const skillId of dto.skill) {

            // Check whether same skill + relationship already exists
            const existing =
                await this.prisma.client.orm.public.UserSkill
                    .where({
                        userId,
                        skillId,
                        relationshipType: dto.relationshipType,
                    })
                    .first();

            let skill;

            if (existing) {
                // Already exists → return existing record
                skill = existing;
            } else {
                // Doesn't exist → create new record
                skill =
                    await this.prisma.client.orm.public.UserSkill.create({
                        userId,
                        skillId,
                        relationshipType: dto.relationshipType,
                    });
            }

            skills.push(skill);
        }

        return {
            relationshipType: dto.relationshipType,
            skill: skills.map((item) => item.skillId),
            data: skills,
        };
    }
    // =====================================
    // GET USER SKILLS
    // =====================================

    async getUserSkills(userId: number) {
        return this.prisma.client.orm.public.UserSkill
            .where({
                userId,
            })
            .all();
    }

    // =====================================
    // UPDATE MULTIPLE USER SKILLS
    // =====================================

    async updateUserSkill(
        userId: number,
        userSkillId: number,
        dto: UpdateUserSkillDto,
    ) {
        // Find existing user skill
        const userSkill =
            await this.prisma.client.orm.public.UserSkill
                .where({
                    id: userSkillId,
                    userId,
                })
                .first();

        if (!userSkill) {
            throw new Error('User skill not found');
        }

        // Validate skill array
        if (!dto.skill || dto.skill.length === 0) {
            throw new Error('At least one skill is required');
        }

        // Remove duplicate skill IDs
        const skillIds = [...new Set(dto.skill)];

        // Get existing user skills
        const existingSkills =
            await this.prisma.client.orm.public.UserSkill
                .where({
                    userId,
                })
                .all();

        // Remove old records belonging to the existing
        // and requested relationship types
        const recordsToDelete = existingSkills.filter(
            (item) =>
                item.relationshipType === userSkill.relationshipType ||
                item.relationshipType === dto.relationshipType,
        );

        for (const item of recordsToDelete) {
            await this.prisma.client.orm.public.UserSkill
                .where({
                    id: item.id,
                    userId,
                })
                .delete();
        }

        // Create updated multiple skills
        const updatedSkills = [];

        for (const skillId of skillIds) {
            const skill =
                await this.prisma.client.orm.public.UserSkill.create({
                    userId,
                    skillId,
                    relationshipType: dto.relationshipType,
                });

            updatedSkills.push(skill);
        }

        return {
            success: true,
            message: 'User skills updated successfully',
            relationshipType: dto.relationshipType,
            skill: skillIds,
            data: updatedSkills,
        };
    }

    // =====================================
    // DELETE USER SKILL
    // =====================================

    async deleteUserSkill(
        userId: number,
        userSkillId: number,
    ) {

        const userSkill =
            await this.prisma.client.orm.public.UserSkill
                .where({
                    id: userSkillId,
                    userId,
                })
                .first();

        if (!userSkill) {
            throw new Error('User skill not found');
        }

        return this.prisma.client.orm.public.UserSkill
            .where({
                id: userSkillId,
                userId,
            })
            .delete();
    }


    // =====================================
    // GET USER PROFILE SKILLS & IDENTITIES
    // =====================================

    async getSkillsByUserId(userId: number) {

        // USER IDENTITY
        const userIdentities =
            await this.prisma.client.orm.public.UserIdentity
                .where({ userId })
                .all();

        const identities = [];

        for (const item of userIdentities) {
            const identityType =
                await this.prisma.client.orm.public.IdentityType
                    .where({ id: item.identityTypeId })
                    .first();

            identities.push({
                ...item,
                identityType,
            });
        }

        // USER CURIOSITY
        const userCuriosities =
            await this.prisma.client.orm.public.UserCuriosity
                .where({ userId })
                .all();

        const curiosities = [];

        for (const item of userCuriosities) {
            const skill =
                await this.prisma.client.orm.public.Skill
                    .where({ id: item.skillId })
                    .first();

            const category = skill
                ? await this.prisma.client.orm.public.SkillCategory
                    .where({ id: skill.categoryId })
                    .first()
                : null;

            curiosities.push({
                ...item,
                skill,
                category,
            });
        }

        // USER SKILLS
        const userSkills =
            await this.prisma.client.orm.public.UserSkill
                .where({ userId })
                .all();

        const skills = [];

        for (const item of userSkills) {
            const skill =
                await this.prisma.client.orm.public.Skill
                    .where({ id: item.skillId })
                    .first();

            const category = skill
                ? await this.prisma.client.orm.public.SkillCategory
                    .where({ id: skill.categoryId })
                    .first()
                : null;

            skills.push({
                ...item,
                skill,
                category,
            });
        }

        return {
            success: true,
            userId,
            identities,
            curiosities,
            skills,
        };
    }

    // =====================================
    // GET USER SKILL SUGGESTIONS
    // =====================================

    async getSkillSuggestions(
        userId: number,
        page = 1,
        limit = 10,
    ) {
        // 1. Validate pagination
        page = Number(page);
        limit = Number(limit);

        if (!Number.isInteger(page) || page < 1) {
            throw new BadRequestException('Invalid page number');
        }

        if (!Number.isInteger(limit) || limit < 1) {
            throw new BadRequestException('Invalid limit');
        }

        limit = Math.min(limit, 50);

        // 2. Get current user's skills
        const currentUserSkills =
            await this.prisma.client.orm.public.UserSkill
                .where({ userId })
                .all();

        // Get unique skill IDs
        const currentSkillIds = [
            ...new Set(
                currentUserSkills.map(
                    (item) => Number(item.skillId),
                ),
            ),
        ];

        // 3. Check if current user has skills
        if (currentSkillIds.length === 0) {
            return {
                success: true,
                message: 'Add skills to get user suggestions',
                pagination: {
                    total: 0,
                    page,
                    limit,
                    totalPages: 0,
                    hasNextPage: false,
                    hasPreviousPage: false,
                },
                data: [],
            };
        }

        // 4. Get all users' skills
        const allUserSkills =
            await this.prisma.client.orm.public.UserSkill
                .all();

        // 5. Group skills by user ID
        const userSkillMap = new Map<number, Set<number>>();

        for (const item of allUserSkills) {
            const candidateUserId = Number(item.userId);

            // Exclude current user
            if (candidateUserId === Number(userId)) {
                continue;
            }

            if (!userSkillMap.has(candidateUserId)) {
                userSkillMap.set(
                    candidateUserId,
                    new Set<number>(),
                );
            }

            userSkillMap
                .get(candidateUserId)!
                .add(Number(item.skillId));
        }

        // 6. Calculate matching percentage
        const suggestions = [];

        for (const [candidateUserId, candidateSkillSet] of userSkillMap) {
            const matchedSkillIds = currentSkillIds.filter(
                (skillId) => candidateSkillSet.has(skillId),
            );

            const matchPercentage = Math.round(
                (matchedSkillIds.length / currentSkillIds.length) * 100,
            );

            // Minimum 60% matching required
            if (matchPercentage < 60) {
                continue;
            }

            suggestions.push({
                userId: candidateUserId,
                matchPercentage,
                matchedCount: matchedSkillIds.length,
            });
        }

        // 7. Sort by highest matching percentage
        suggestions.sort(
            (a, b) =>
                b.matchPercentage - a.matchPercentage ||
                b.matchedCount - a.matchedCount,
        );

        // 8. Pagination
        const total = suggestions.length;
        const totalPages = Math.ceil(total / limit);
        const offset = (page - 1) * limit;

        const paginatedSuggestions = suggestions.slice(
            offset,
            offset + limit,
        );

        const candidateUserIds = paginatedSuggestions.map(
            (item) => item.userId,
        );

        // 9. Fetch user details
        const users = candidateUserIds.length > 0
            ? await this.prisma.client.orm.public.User
                .where((user) => user.id.in(candidateUserIds))
                .all()
            : [];

        // 10. Fetch profile details
        const profiles = candidateUserIds.length > 0
            ? await this.prisma.client.orm.public.UserProfile
                .where((profile) =>
                    profile.userId.in(candidateUserIds),
                )
                .all()
            : [];

        // 11. Build final response
        const data = paginatedSuggestions.map((suggestion) => {
            const user = users.find(
                (item) =>
                    Number(item.id) === suggestion.userId,
            );

            const profile = profiles.find(
                (item) =>
                    Number(item.userId) === suggestion.userId,
            );

            return {
                userId: suggestion.userId,
                name: user?.name ?? null,
                username: profile?.username ?? null,
                avatarUrl: profile?.avatarUrl ?? null,
                matchPercentage: suggestion.matchPercentage,
            };
        });

        // 12. Return response
        return {
            success: true,
            message: 'Skill suggestions fetched successfully',
            pagination: {
                total,
                page,
                limit,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
            data,
        };
    }

    // =====================================
    // GET USER CURIOSITY SUGGESTIONS
    // =====================================

    async getCuriositySuggestions(
        userId: number,
        page = 1,
        limit = 10,
    ) {
        // 1. Validate pagination
        page = Number(page);
        limit = Number(limit);

        if (!Number.isInteger(page) || page < 1) {
            throw new BadRequestException('Invalid page number');
        }

        if (!Number.isInteger(limit) || limit < 1) {
            throw new BadRequestException('Invalid limit');
        }

        limit = Math.min(limit, 50);

        // 2. Get current user's curiosities
        const currentUserCuriosities =
            await this.prisma.client.orm.public.UserCuriosity
                .where({ userId })
                .all();

        // Get unique curiosity IDs
        const currentCuriosityIds = [
            ...new Set(
                currentUserCuriosities.map(
                    (item) => Number(item.skillId),
                ),
            ),
        ];

        // 3. Check if current user has curiosities
        if (currentCuriosityIds.length === 0) {
            return {
                success: true,
                message: 'Add curiosities to get user suggestions',
                pagination: {
                    total: 0,
                    page,
                    limit,
                    totalPages: 0,
                    hasNextPage: false,
                    hasPreviousPage: false,
                },
                data: [],
            };
        }

        // 4. Get all users' curiosities
        const allCuriosities =
            await this.prisma.client.orm.public.UserCuriosity
                .all();

        // 5. Group curiosities by user ID
        const userCuriosityMap = new Map<number, Set<number>>();

        for (const item of allCuriosities) {
            const candidateUserId = Number(item.userId);

            // Exclude current user
            if (candidateUserId === Number(userId)) {
                continue;
            }

            if (!userCuriosityMap.has(candidateUserId)) {
                userCuriosityMap.set(
                    candidateUserId,
                    new Set<number>(),
                );
            }

            userCuriosityMap
                .get(candidateUserId)!
                .add(Number(item.skillId));
        }

        // 6. Calculate matching percentage
        const suggestions = [];

        for (const [candidateUserId, candidateCuriositySet] of userCuriosityMap) {
            const matchedCuriosityIds = currentCuriosityIds.filter(
                (curiosityId) => candidateCuriositySet.has(curiosityId),
            );

            const matchPercentage = Math.round(
                (matchedCuriosityIds.length / currentCuriosityIds.length) * 100,
            );

            // Minimum 60% matching required
            if (matchPercentage < 60) {
                continue;
            }

            suggestions.push({
                userId: candidateUserId,
                matchPercentage,
                matchedCount: matchedCuriosityIds.length,
            });
        }

        // 7. Sort by highest matching percentage
        suggestions.sort(
            (a, b) =>
                b.matchPercentage - a.matchPercentage ||
                b.matchedCount - a.matchedCount,
        );

        // 8. Pagination
        const total = suggestions.length;
        const totalPages = Math.ceil(total / limit);
        const offset = (page - 1) * limit;

        const paginatedSuggestions = suggestions.slice(
            offset,
            offset + limit,
        );

        const candidateUserIds = paginatedSuggestions.map(
            (item) => item.userId,
        );

        // 9. Fetch user details
        const users = candidateUserIds.length > 0
            ? await this.prisma.client.orm.public.User
                .where((user) => user.id.in(candidateUserIds))
                .all()
            : [];

        // 10. Fetch profile details
        const profiles = candidateUserIds.length > 0
            ? await this.prisma.client.orm.public.UserProfile
                .where((profile) =>
                    profile.userId.in(candidateUserIds),
                )
                .all()
            : [];

        // 11. Build final response
        const data = paginatedSuggestions.map((suggestion) => {
            const user = users.find(
                (item) =>
                    Number(item.id) === suggestion.userId,
            );

            const profile = profiles.find(
                (item) =>
                    Number(item.userId) === suggestion.userId,
            );

            return {
                userId: suggestion.userId,
                name: user?.name ?? null,
                username: profile?.username ?? null,
                avatarUrl: profile?.avatarUrl ?? null,
                matchPercentage: suggestion.matchPercentage,
            };
        });

        // 12. Return response
        return {
            success: true,
            message: 'Curiosity suggestions fetched successfully',
            pagination: {
                total,
                page,
                limit,
                totalPages,
                hasNextPage: page < totalPages,
                hasPreviousPage: page > 1,
            },
            data,
        };
    }


    // =====================================
    // GET TOTAL SKILLS COUNT
    // =====================================

    async getTotalSkillsCount() {
        const skills =
            await this.prisma.client.orm.public.Skill.all();

        return {
            success: true,
            message: 'Total skills count fetched successfully',
            data: {
                totalSkills: skills.length,
            },
        };
    }

    // =====================================
    // GET ALL ACTIVE SKILLS
    // =====================================

    async getAllSkills() {
        const skills =
            await this.prisma.client.orm.public.Skill
                .where({
                    isActive: true,
                })
                .all();

        return {
            success: true,
            totalSkills: skills.length,
            data: skills.map((skill) => ({
                id: Number(skill.id),
                name: skill.name,
                categoryId: Number(skill.categoryId),
            })),
        };
    }

}