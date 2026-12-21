import {
    Body,
    Controller,
    Delete,
    Get,
    Header,
    Param,
    ParseIntPipe,
    Patch,
    Post,
    Query,
    Req,
    UseGuards,
} from '@nestjs/common';

import { SkillService } from './skill.service';

import { CreateUserCuriosityDto } from './dto/create-user-curiosity.dto';

import { UpdateUserCuriosityDto } from './dto/update-user-curiosity.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

import { CreateUserSkillDto } from './dto/create-user-skill.dto';

import { UpdateUserSkillDto } from './dto/update-user-skill.dto';

@Controller('skills')
export class SkillController {
    constructor(
        private readonly skillService: SkillService,
    ) { }

    // =====================================
    // GET ALL SKILL CATEGORIES
    // =====================================

    @Get('categories')
    async getSkillCategories() {
        return this.skillService.getSkillCategories();
    }

    // =====================================
    // GET SKILLS BY CATEGORY
    // =====================================

    @Get('categories/:categoryId/skills')
    async getSkillsByCategory(
        @Param('categoryId') categoryId: string,
    ) {
        return this.skillService.getSkillsByCategory(
            Number(categoryId),
        );
    }

    // =====================================
    // CREATE USER CURIOSITY
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Post('curiosity')
    async createUserCuriosity(
        @Req() req: any,
        @Body() dto: CreateUserCuriosityDto,
    ) {
        const userId = req.user.userId;

        return this.skillService.createUserCuriosity(
            userId,
            dto,
        );
    }

    // =====================================
    // GET USER CURIOSITY
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('curiosity')
    async getUserCuriosity(
        @Req() req: any,
    ) {
        const userId = req.user.userId;

        return this.skillService.getUserCuriosity(
            userId,
        );
    }

    @UseGuards(JwtAuthGuard)
    @Patch('curiosity')
    async updateUserCuriosity(
        @Req() req: any,
        @Body() dto: UpdateUserCuriosityDto,
    ) {
        const userId = req.user.userId;

        return this.skillService.updateUserCuriosity(
            userId,
            dto,
        );
    }

    @UseGuards(JwtAuthGuard)
    @Delete('curiosity/:id')
    async deleteUserCuriosity(
        @Req() req: any,
        @Param('id', ParseIntPipe) skillId: number,
    ) {
        const userId = req.user.userId;

        return this.skillService.deleteUserCuriosity(
            userId,
            skillId,
        );
    }

    @UseGuards(JwtAuthGuard)
    @Post('user-skills')
    async createUserSkills(
        @Req() req: any,
        @Body() dto: CreateUserSkillDto,
    ) {
        const userId = req.user.userId;

        return this.skillService.createUserSkills(
            userId,
            dto,
        );
    }

    @UseGuards(JwtAuthGuard)
    @Get('user-skills')
    async getUserSkills(
        @Req() req: any,
    ) {
        const userId = req.user.userId;

        return this.skillService.getUserSkills(
            userId,
        );
    }

    @UseGuards(JwtAuthGuard)
    @Patch('user-skills/:id')
    async updateUserSkill(
        @Req() req: any,
        @Param('id') id: string,
        @Body() dto: UpdateUserSkillDto,
    ) {
        const userId = req.user.userId;

        return this.skillService.updateUserSkill(
            userId,
            Number(id),
            dto,
        );
    }

    @UseGuards(JwtAuthGuard)
    @Delete('user-skills/:id')
    async deleteUserSkill(
        @Req() req: any,
        @Param('id') id: string,
    ) {
        const userId = req.user.userId;

        return this.skillService.deleteUserSkill(
            userId,
            Number(id),
        );
    }

    // =====================================
    // GET USER DETAILS, SKILLS AND POSTS BY USER ID
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('user/:userId/skills-posts')
    async getSkillsAndPostsByUserId(
        @Param('userId') userId: string,
    ) {
        return this.skillService.getSkillsByUserId(
            Number(userId),
        );
    }

    @UseGuards(JwtAuthGuard)
    @Get('users/:userId/profile-details')
    async getUserProfileDetails(
        @Param('userId', ParseIntPipe) userId: number,
    ) {
        return this.skillService.getSkillsByUserId(userId);
    }

    // =====================================
    // GET USER SKILL SUGGESTIONS
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('suggestions/skills')
    async getSkillSuggestions(
        @Req() req: any,
        @Query('page') page = 1,
        @Query('limit') limit = 10,
    ) {
        const userId = req.user.userId;

        return this.skillService.getSkillSuggestions(
            userId,
            Number(page),
            Number(limit),
        );
    }

    // =====================================
    // GET USER CURIOSITY SUGGESTIONS
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('suggestions/curiosities')
    async getCuriositySuggestions(
        @Req() req: any,
        @Query('page') page = 1,
        @Query('limit') limit = 10,
    ) {
        const userId = req.user.userId;

        return this.skillService.getCuriositySuggestions(
            userId,
            Number(page),
            Number(limit),
        );
    }

    // =====================================
    // GET TOTAL SKILLS COUNT
    // =====================================

    @Get('total-count')
    async getTotalSkillsCount() {
        return this.skillService.getTotalSkillsCount();
    }

    // =====================================
    // GET ALL SKILLS
    // =====================================

    @Get('all')
    @Header('Cache-Control', 'public, max-age=86400')
    async getAllSkills() {
        return this.skillService.getAllSkills();
    }
}