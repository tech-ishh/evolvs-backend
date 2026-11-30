
import {
    Body,
    Controller,
    Post,
    Get,
    Query,
} from '@nestjs/common';

import { AdminService } from './admin.service';

@Controller('admin')
export class AdminController {
    constructor(
        private readonly adminService: AdminService,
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
        return this.adminService.getDashboardSummary();
    }

    // Admin - Reaction Summary API
    @Get('dashboard/reaction-summary')
    async getReactionSummary() {
        return this.adminService.getReactionSummary();
    }


    // Admin - Get All Users API
    @Get('users')
    async getAllUsers(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        return this.adminService.getAllUsers(
            page ? Number(page) : 1,
            limit ? Number(limit) : 100,
        );
    }


    // Admin - Get All Posts API
    @Get('posts')
    async getAllPosts(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
    ) {
        return this.adminService.getAllPosts(
            page ? Number(page) : 1,
            limit ? Number(limit) : 100,
        );
    }

    // Admin - Skill Post Summary API
    @Get('dashboard/skill-post-summary')
    async getSkillPostSummary() {
        return this.adminService.getSkillPostSummary();
    }

    // Admin - Identity Wise User Summary API
    @Get('dashboard/identity-user-summary')
    async getIdentityUserSummary() {
        return this.adminService.getIdentityUserSummary();
    }

    // Admin - Latest 5 Registered Users API
    @Get('users/latest')
    async getLatestUsers() {
        return this.adminService.getLatestUsers();
    }

    // Admin - Latest 5 Created Posts API
    @Get('posts/latest')
    async getLatestPosts() {
        return this.adminService.getLatestPosts();
    }

    // admin.controller.ts

    // Admin - Error Notifications API

    @Get('notifications/errors')
    async getErrorNotifications() {
        return this.adminService.getErrorNotifications();
    }

    // Admin - Overall Performance Overview API
    @Get('dashboard/performance-overview')
    async getPerformanceOverview() {
        return this.adminService.getPerformanceOverview();
    }

}
