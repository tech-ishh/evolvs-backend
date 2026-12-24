
import {
    Body,
    Controller,
    Post,
    Get,
    Query,
} from '@nestjs/common';

import { AdminService } from './admin.service';
import { AdminGateway } from './admin.gateway';

@Controller('admin')
export class AdminController {
    constructor(
        private readonly adminService: AdminService,
        private readonly adminGateway: AdminGateway,
    ) { }

    // Admin Login API
    @Post('login')
    async login(
        @Body()
        body: {
            email: string;
            password: string;
        },
    ) {
        return this.adminService.login(body);
    }

    // Admin Dashboard Summary API
    @Get('dashboard/summary')
    async getDashboardSummary() {
        const response = await this.adminService.getDashboardSummary();

        this.adminGateway.emitAdminResponse(
            'ADMIN_DASHBOARD_SUMMARY',
            response,
        );

        return response;
    }

    // Admin - Reaction Summary API
    @Get('dashboard/reaction-summary')
    async getReactionSummary() {
        const response = await this.adminService.getReactionSummary();

        this.adminGateway.emitAdminResponse(
            'ADMIN_REACTION_SUMMARY',
            response,
        );

        return response;
    }


    // Admin - Get All Users API
    @Get('users')
    async getAllUsers(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        const response = await this.adminService.getAllUsers(
            page ? Number(page) : 1,
            limit ? Number(limit) : 100,
        );

        this.adminGateway.emitAdminResponse(
            'ADMIN_USERS_RESPONSE',
            response,
        );

        return response;
    }


    // Admin - Get All Posts API
    @Get('posts')
    async getAllPosts(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        const response = await this.adminService.getAllPosts(
            page ? Number(page) : 1,
            limit ? Number(limit) : 100,
        );

        this.adminGateway.emitAdminResponse(
            'ADMIN_POSTS_RESPONSE',
            response,
        );

        return response;
    }

    // Admin - Skill Post Summary API
    @Get('dashboard/skill-post-summary')
    async getSkillPostSummary() {
        const response = await this.adminService.getSkillPostSummary();

        this.adminGateway.emitAdminResponse(
            'ADMIN_SKILL_POST_SUMMARY',
            response,
        );

        return response;
    }

    // Admin - Identity Wise User Summary API
    @Get('dashboard/identity-user-summary')
    async getIdentityUserSummary() {
        const response = await this.adminService.getIdentityUserSummary();

        this.adminGateway.emitAdminResponse(
            'ADMIN_IDENTITY_USER_SUMMARY',
            response,
        );

        return response;
    }

    // Admin - Latest 5 Registered Users API
    @Get('users/latest')
    async getLatestUsers() {
        const response = await this.adminService.getLatestUsers();

        this.adminGateway.emitAdminResponse(
            'ADMIN_LATEST_USERS',
            response,
        );

        return response;
    }

    // Admin - Latest 5 Created Posts API
    @Get('posts/latest')
    async getLatestPosts() {
        const response = await this.adminService.getLatestPosts();

        this.adminGateway.emitAdminResponse(
            'ADMIN_LATEST_POSTS',
            response,
        );

        return response;
    }

    // admin.controller.ts

    // Admin - Error Notifications API

    @Get('notifications/errors')
    async getErrorNotifications() {
        const response = await this.adminService.getErrorNotifications();

        this.adminGateway.emitAdminResponse(
            'ADMIN_ERROR_NOTIFICATIONS',
            response,
        );

        return response;
    }

    // Admin - Overall Performance Overview API
    @Get('dashboard/performance-overview')
    async getPerformanceOverview() {
        const response = await this.adminService.getPerformanceOverview();

        this.adminGateway.emitAdminResponse(
            'ADMIN_PERFORMANCE_OVERVIEW',
            response,
        );

        return response;
    }

    @Get('dashboard/active-users-count')
    async getActiveUsersCount() {
        const response = await this.adminService.getActiveUsersCount();

        this.adminGateway.emitAdminResponse(
            'ADMIN_ACTIVE_USERS_COUNT',
            response,
        );

        return response;
    }


    @Get('dashboard/connection-request-counts')
    async getConnectionRequestCounts(
        @Query('days') days: string,
    ) {
        const response =
            await this.adminService.getConnectionRequestCounts(
                Number(days),
            );

        this.adminGateway.emitAdminResponse(
            'ADMIN_CONNECTION_REQUEST_COUNTS',
            response,
        );

        return response;
    }


}
