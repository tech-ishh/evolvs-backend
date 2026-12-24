
import {
    Injectable,
    UnauthorizedException,
    BadRequestException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { ApiLogsService } from '../api-logs/api-logs.service';

@Injectable()
export class AdminService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly apiLogsService: ApiLogsService,
    ) { }

    // Admin Login
    async login(data: {
        email: string;
        password: string;
    }) {
        const admin = await this.prisma.client.orm.public.Admin
            .where({ email: data.email })
            .first();

        if (!admin || admin.password !== data.password) {
            throw new UnauthorizedException('Invalid email or password');
        }

        if (admin.status !== 'ACTIVE') {
            throw new UnauthorizedException('Admin account is not active');
        }

        return {
            message: 'Admin login successful',
            admin: {
                id: admin.id,
                name: admin.name,
                email: admin.email,
                role: admin.role,
                status: admin.status,
                lastLoginAt: admin.lastLoginAt,
                createdAt: admin.createdAt,
                updatedAt: admin.updatedAt,
            },
        };
    }


    async getDashboardSummary() {
        const [users, posts, reactions] = await Promise.all([
            this.prisma.client.orm.public.User
                .where({})
                .all(),

            this.prisma.client.orm.public.Post
                .where({})
                .all(),

            this.prisma.client.orm.public.PostReaction
                .where({})
                .all(),
        ]);

        return {
            success: true,
            data: {
                totalUsers: users.length,
                totalPosts: posts.length,
                totalReactions: reactions.length,
            },
        };
    }


    async getReactionSummary() {
        const [reactions, learningRecords] = await Promise.all([
            this.prisma.client.orm.public.PostReaction
                .where({})
                .all(),

            this.prisma.client.orm.public.PostLearning
                .where({})
                .all(),
        ]);

        const totalAppreciate = reactions.filter(
            (item) => item.reactionType === 'APPRECIATE',
        ).length;

        const totalHelpful = reactions.filter(
            (item) => item.reactionType === 'HELPFUL',
        ).length;

        const totalLearned = learningRecords.length;

        return {
            success: true,
            message: 'Reaction summary fetched successfully',
            data: {
                totalAppreciate,
                totalHelpful,
                totalLearned,
            },
        };
    }


    async getAllUsers(page = 1, limit = 100) {
        // Validate pagination
        page = Number(page);
        limit = Number(limit);

        if (!Number.isInteger(page) || page < 1) {
            throw new BadRequestException('Invalid page number');
        }

        if (!Number.isInteger(limit) || limit < 1) {
            throw new BadRequestException('Invalid limit');
        }

        // Maximum 100 records per request
        limit = Math.min(limit, 100);

        const offset = (page - 1) * limit;

        // Total users count
        const allUsers = await this.prisma.client.orm.public.User.all();
        const total = allUsers.length;

        // Fetch only current page users
        const users = await this.prisma.client.orm.public.User
            .orderBy((user) => user.createdAt.desc())
            .limit(limit)
            .offset(offset)
            .all();

        const userIds = users.map((user) => user.id);

        // Fetch related data for current page users
        const [profiles, identities, loginSessions] = await Promise.all([
            userIds.length > 0
                ? this.prisma.client.orm.public.UserProfile
                    .where((profile) => profile.userId.in(userIds))
                    .all()
                : [],

            userIds.length > 0
                ? this.prisma.client.orm.public.UserIdentity
                    .where((identity) => identity.userId.in(userIds))
                    .all()
                : [],

            userIds.length > 0
                ? this.prisma.client.orm.public.UserLoginSession
                    .where((session) => session.userId.in(userIds))
                    .orderBy((session) => session.loggedInAt.desc())
                    .all()
                : [],
        ]);

        // Get identity type IDs
        const identityTypeIds = [
            ...new Set(
                identities.map((identity) => identity.identityTypeId),
            ),
        ];

        // Fetch identity types
        const identityTypes = identityTypeIds.length > 0
            ? await this.prisma.client.orm.public.IdentityType
                .where((type) => type.id.in(identityTypeIds))
                .all()
            : [];

        // Prepare response
        const data = users.map((user) => {
            const profile = profiles.find(
                (item) => Number(item.userId) === Number(user.id),
            );

            const userIdentities = identities.filter(
                (item) => Number(item.userId) === Number(user.id),
            );

            const identityNames = userIdentities
                .map((identity) =>
                    identityTypes.find(
                        (type) =>
                            Number(type.id) === Number(identity.identityTypeId),
                    )?.name ?? null,
                )
                .filter(Boolean);

            // Get latest login session
            const latestSession = loginSessions.find(
                (session) => Number(session.userId) === Number(user.id),
            );

            return {
                userId: Number(user.id),
                username: profile?.username ?? null,
                avatarUrl: profile?.avatarUrl ?? null,
                identity: identityNames,
                createdAt: user.createdAt,
                country: profile?.countryCode ?? null,

                sessionStatus: latestSession?.status ?? null,
            };
        });

        const totalPages = Math.ceil(total / limit);

        return {
            success: true,
            message: 'Users fetched successfully',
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



    // Get All Posts for Admin Panel

    async getAllPosts(page = 1, limit = 100) {
        page = Number(page);
        limit = Number(limit);

        if (!Number.isInteger(page) || page < 1) {
            throw new BadRequestException('Invalid page number');
        }

        if (!Number.isInteger(limit) || limit < 1) {
            throw new BadRequestException('Invalid limit');
        }

        limit = Math.min(limit, 100);

        const offset = (page - 1) * limit;

        // Total posts count
        const allPosts = await this.prisma.client.orm.public.Post
            .where({})
            .all();

        const total = allPosts.length;

        // Fetch only current page posts
        const posts = await this.prisma.client.orm.public.Post
            .where({})
            .orderBy((post) => post.createdAt.desc())
            .limit(limit)
            .offset(offset)
            .all();

        if (posts.length === 0) {
            const totalPages = Math.ceil(total / limit);

            return {
                success: true,
                message: 'All posts fetched successfully',
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages,
                    hasNextPage: page < totalPages,
                    hasPreviousPage: page > 1,
                },
                data: [],
            };
        }

        const postIds = posts.map((post) => Number(post.id));
        const userIds = [...new Set(posts.map((post) => Number(post.userId)))];

        const [users, userProfiles, media, postSkills, reactions, learningRecords] =
            await Promise.all([
                this.prisma.client.orm.public.User
                    .where((user) => user.id.in(userIds)).all(),

                this.prisma.client.orm.public.UserProfile
                    .where((profile) => profile.userId.in(userIds)).all(),

                this.prisma.client.orm.public.PostMedia
                    .where((item) => item.postId.in(postIds))
                    .orderBy((item) => item.position.asc()).all(),

                this.prisma.client.orm.public.PostSkill
                    .where((item) => item.postId.in(postIds)).all(),

                this.prisma.client.orm.public.PostReaction
                    .where((item) => item.postId.in(postIds)).all(),

                this.prisma.client.orm.public.PostLearning
                    .where((item) => item.postId.in(postIds)).all(),
            ]);

        const skillIds = [...new Set(
            postSkills.map((item) => Number(item.skillId)),
        )];

        const skills = skillIds.length > 0
            ? await this.prisma.client.orm.public.Skill
                .where((skill) => skill.id.in(skillIds)).all()
            : [];

        const data = posts.map((post) => {
            const postId = Number(post.id);
            const userId = Number(post.userId);

            const postReactions = reactions.filter(
                (reaction) => Number(reaction.postId) === postId,
            );

            const postLearningRecords = learningRecords.filter(
                (learning) => Number(learning.postId) === postId,
            );

            return {
                ...post,

                user: {
                    name: users.find(
                        (user) => Number(user.id) === userId,
                    )?.name ?? null,

                    avatarUrl: userProfiles.find(
                        (profile) => Number(profile.userId) === userId,
                    )?.avatarUrl ?? null,
                },

                media: media.filter(
                    (item) => Number(item.postId) === postId,
                ),

                skills: postSkills
                    .filter((item) => Number(item.postId) === postId)
                    .map((postSkill) => {
                        const skill = skills.find(
                            (item) => Number(item.id) === Number(postSkill.skillId),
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
                    APPRECIATE: postReactions.filter(
                        (item) => item.reactionType === 'APPRECIATE',
                    ).length,

                    HELPFUL: postReactions.filter(
                        (item) => item.reactionType === 'HELPFUL',
                    ).length,
                },

                learningCount: postLearningRecords.length,
            };
        });

        const totalPages = Math.ceil(total / limit);

        return {
            success: true,
            message: 'All posts fetched successfully',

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

    // Admin - Skill Wise Post Summary
    async getSkillPostSummary() {
        // Fetch all skills and post-skill relations
        const [skills, postSkills] = await Promise.all([
            this.prisma.client.orm.public.Skill
                .where({})
                .all(),

            this.prisma.client.orm.public.PostSkill
                .where({})
                .all(),
        ]);

        // Count posts for each skill
        const data = skills
            .map((skill) => {
                const totalPosts = postSkills.filter(
                    (postSkill) =>
                        Number(postSkill.skillId) === Number(skill.id),
                ).length;

                return {
                    skillId: Number(skill.id),
                    skillName: skill.name,
                    totalPosts,
                };
            })

            // Remove skills that have zero posts
            .filter((skill) => skill.totalPosts > 0);

        return {
            success: true,
            message: 'Skill post summary fetched successfully',
            totalSkills: data.length,
            data,
        };
    }

    // Admin - Identity Wise User Summary
    async getIdentityUserSummary() {
        // Fetch all identity types and user identity records
        const [identityTypes, userIdentities] = await Promise.all([
            this.prisma.client.orm.public.IdentityType
                .where({})
                .all(),

            this.prisma.client.orm.public.UserIdentity
                .where({})
                .all(),
        ]);

        // Count users for each identity
        const data = identityTypes
            .map((identity) => {
                const totalUsers = userIdentities.filter(
                    (userIdentity) =>
                        Number(userIdentity.identityTypeId) ===
                        Number(identity.id),
                ).length;

                return {
                    identityId: Number(identity.id),
                    identityName: identity.name,
                    totalUsers,
                };
            })

            // Remove identities with zero users
            .filter((identity) => identity.totalUsers > 0);

        return {
            success: true,
            message: 'Identity user summary fetched successfully',
            totalIdentities: data.length,
            data,
        };
    }


    // Admin - Get Latest 5 Registered Users
    async getLatestUsers() {
        // Fetch latest 5 registered users
        const users = await this.prisma.client.orm.public.User
            .where({})
            .orderBy((user) => user.createdAt.desc())
            .limit(5)
            .all();

        if (users.length === 0) {
            return {
                success: true,
                message: 'Latest 5 users fetched successfully',
                totalUsers: 0,
                data: [],
            };
        }

        const userIds = users.map((user) => Number(user.id));

        // Fetch login sessions of these 5 users
        const loginSessions = await this.prisma.client.orm.public.UserLoginSession
            .where((session) => session.userId.in(userIds))
            .orderBy((session) => session.loggedInAt.desc())
            .all();

        return {
            success: true,
            message: 'Latest 5 users fetched successfully',
            totalUsers: users.length,

            data: users.map((user) => {
                // Get latest login session of each user
                const latestSession = loginSessions.find(
                    (session) =>
                        Number(session.userId) === Number(user.id),
                );

                return {
                    userId: Number(user.id),
                    name: user.name,
                    email: user.email,
                    createdAt: user.createdAt,

                    sessionStatus: latestSession?.status ?? null,
                };
            }),
        };
    }


    // Admin - Get Latest 5 Posts with Complete Data
    async getLatestPosts() {
        // Fetch latest 5 posts
        const posts = await this.prisma.client.orm.public.Post
            .where({})
            .orderBy((post) => post.createdAt.desc())
            .limit(5)
            .all();

        if (posts.length === 0) {
            return {
                success: true,
                message: 'Latest 5 posts fetched successfully',
                totalPosts: 0,
                data: [],
            };
        }

        // Get unique post IDs and user IDs
        const postIds = posts.map((post) => Number(post.id));

        const userIds = [
            ...new Set(posts.map((post) => Number(post.userId))),
        ];

        // Fetch all related data
        const [
            users,
            userProfiles,
            media,
            postSkills,
            reactions,
            learningRecords,
        ] = await Promise.all([
            this.prisma.client.orm.public.User
                .where((user) => user.id.in(userIds))
                .all(),

            this.prisma.client.orm.public.UserProfile
                .where((profile) => profile.userId.in(userIds))
                .all(),

            this.prisma.client.orm.public.PostMedia
                .where((item) => item.postId.in(postIds))
                .orderBy((item) => item.position.asc())
                .all(),

            this.prisma.client.orm.public.PostSkill
                .where((item) => item.postId.in(postIds))
                .all(),

            this.prisma.client.orm.public.PostReaction
                .where((item) => item.postId.in(postIds))
                .all(),

            this.prisma.client.orm.public.PostLearning
                .where((item) => item.postId.in(postIds))
                .all(),
        ]);

        // Get all related skills
        const skillIds = [
            ...new Set(
                postSkills.map((item) => Number(item.skillId)),
            ),
        ];

        const skills = skillIds.length > 0
            ? await this.prisma.client.orm.public.Skill
                .where((skill) => skill.id.in(skillIds))
                .all()
            : [];

        // Prepare complete post response
        const data = posts.map((post) => {
            const postId = Number(post.id);
            const userId = Number(post.userId);

            const postReactions = reactions.filter(
                (item) => Number(item.postId) === postId,
            );

            const postLearningRecords = learningRecords.filter(
                (item) => Number(item.postId) === postId,
            );

            return {
                ...post,

                user: {
                    name: users.find(
                        (user) => Number(user.id) === userId,
                    )?.name ?? null,

                    avatarUrl: userProfiles.find(
                        (profile) =>
                            Number(profile.userId) === userId,
                    )?.avatarUrl ?? null,
                },

                media: media.filter(
                    (item) => Number(item.postId) === postId,
                ),

                skills: postSkills
                    .filter(
                        (item) => Number(item.postId) === postId,
                    )
                    .map((postSkill) => {
                        const skill = skills.find(
                            (item) =>
                                Number(item.id) ===
                                Number(postSkill.skillId),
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
                    APPRECIATE: postReactions.filter(
                        (item) => item.reactionType === 'APPRECIATE',
                    ).length,

                    HELPFUL: postReactions.filter(
                        (item) => item.reactionType === 'HELPFUL',
                    ).length,
                },

                learningCount: postLearningRecords.length,
            };
        });

        return {
            success: true,
            message: 'Latest 5 posts fetched successfully',
            totalPosts: data.length,
            data,
        };
    }

    // admin.service.ts
    async getErrorNotifications() {
        return this.apiLogsService.getErrorNotifications();
    }

    // =============================================
    // ADMIN - OVERALL PERFORMANCE OVERVIEW
    // =============================================

    async getPerformanceOverview() {

        // 1. Define date ranges
        const now = Date.now();

        const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

        // Current 7 days
        const currentStartDate = now - SEVEN_DAYS;

        // Previous 7 days
        const previousStartDate = currentStartDate - SEVEN_DAYS;


        // 2. Fetch all records from database
        const [
            users,
            posts,
            reactions,
            learningRecords,
        ] = await Promise.all([

            this.prisma.client.orm.public.User
                .where({})
                .all(),

            this.prisma.client.orm.public.Post
                .where({})
                .all(),

            this.prisma.client.orm.public.PostReaction
                .where({})
                .all(),

            this.prisma.client.orm.public.PostLearning
                .where({})
                .all(),

        ]);


        // 3. Convert Date / Temporal values into timestamps
        const getTimestamp = (value: any): number => {

            if (!value) {
                return NaN;
            }

            // Normal JavaScript Date
            if (value instanceof Date) {
                return value.getTime();
            }

            // Prisma Temporal.Instant
            if (typeof value.epochMilliseconds === 'number') {
                return value.epochMilliseconds;
            }

            // String date fallback
            return Date.parse(value.toString());
        };


        // 4. Calculate performance statistics
        const calculatePerformance = (
            records: any[],
            dateField: string,
        ) => {

            // Total records
            const totalCount = records.length;


            // Current 7 days count
            const currentCount = records.filter((record) => {

                const timestamp = getTimestamp(record[dateField]);

                return (
                    timestamp >= currentStartDate &&
                    timestamp <= now
                );

            }).length;


            // Previous 7 days count
            const previousCount = records.filter((record) => {

                const timestamp = getTimestamp(record[dateField]);

                return (
                    timestamp >= previousStartDate &&
                    timestamp < currentStartDate
                );

            }).length;


            // Difference between current and previous period
            const changeCount = currentCount - previousCount;


            // Calculate percentage
            let changePercentage: number | null = 0;

            if (previousCount > 0) {

                changePercentage = Number(
                    ((changeCount / previousCount) * 100).toFixed(2),
                );

            } else if (currentCount > 0) {

                // No previous records available
                changePercentage = null;

            }


            // Determine trend
            let trend = 'NO_CHANGE';

            if (changeCount > 0) {

                trend = 'INCREASED';

            } else if (changeCount < 0) {

                trend = 'DECREASED';

            }


            // Return statistics
            return {
                totalCount,
                currentCount,
                previousCount,
                changeCount,
                changePercentage,
                trend,
            };

        };


        // 5. Calculate all four sections
        const data = {

            posts: calculatePerformance(
                posts,
                'createdAt',
            ),

            users: calculatePerformance(
                users,
                'createdAt',
            ),

            reactions: calculatePerformance(
                reactions,
                'createdAt',
            ),

            learningContent: calculatePerformance(
                learningRecords,
                'createdAt',
            ),

        };


        // 6. Return final response
        return {

            success: true,

            message: 'Overall performance overview fetched successfully',

            period: {

                current: {
                    from: new Date(currentStartDate).toISOString(),
                    to: new Date(now).toISOString(),
                },

                previous: {
                    from: new Date(previousStartDate).toISOString(),
                    to: new Date(currentStartDate).toISOString(),
                },

            },

            data,

        };

    }

    // Admin - Get Total Active Users Count
    async getActiveUsersCount() {
        // Fetch all users
        const users = await this.prisma.client.orm.public.User
            .where({})
            .all();

        const totalUsers = users.length;

        if (totalUsers === 0) {
            return {
                success: true,
                message: 'Active users count fetched successfully',
                data: {
                    totalUsers: 0,
                    activeUsers: 0,
                },
            };
        }

        // Fetch all login sessions
        const loginSessions = await this.prisma.client.orm.public.UserLoginSession
            .where({})
            .orderBy((session) => session.loggedInAt.desc())
            .all();

        // Get latest session for each user
        const latestSessions = new Map<number, any>();

        for (const session of loginSessions) {
            const userId = Number(session.userId);

            if (!latestSessions.has(userId)) {
                latestSessions.set(userId, session);
            }
        }

        // Count users whose latest session is ACTIVE
        const activeUsers = users.filter((user) => {
            const latestSession = latestSessions.get(Number(user.id));

            return latestSession?.status === 'ACTIVE';
        }).length;

        return {
            success: true,
            message: 'Active users count fetched successfully',
            data: {
                totalUsers,
                activeUsers,
            },
        };
    }


    // =====================================
    // ADMIN - CONNECTION REQUEST COUNTS
    // =====================================

    async getConnectionRequestCounts(days: number) {

        // 1. Validate selected days
        if (!Number.isInteger(days) || days < 1) {
            throw new BadRequestException(
                'Days must be a positive integer',
            );
        }

        // 2. Fetch all connection requests
        const connections =
            await this.prisma.client.orm.public.Connection
                .where({})
                .all();

        // 3. Current timestamp
        const now = Date.now();

        // 4. Calculate selected period start date
        const startTime =
            now - days * 24 * 60 * 60 * 1000;

        // 5. Convert Date / Temporal / String to timestamp
        const getTimestamp = (value: any): number => {

            if (!value) {
                return NaN;
            }

            if (value instanceof Date) {
                return value.getTime();
            }

            if (typeof value.epochMilliseconds === 'number') {
                return value.epochMilliseconds;
            }

            return Date.parse(value.toString());
        };

        // 6. Count requests created within selected days
        const count = connections.filter((connection) => {

            const createdAt = getTimestamp(connection.createdAt);

            return (
                createdAt >= startTime &&
                createdAt <= now
            );

        }).length;

        // 7. Return response
        return {
            success: true,
            message: 'Connection request count fetched successfully',

            data: {
                days,
                count,
                totalRequests: connections.length,
            },
        };
    }

}
