import {
    Body,
    Controller,
    Get,
    Param,
    Patch,
    Post,
    Delete,
    Req,
    UseGuards,
    ParseIntPipe
} from '@nestjs/common';

import { IdentityService } from './identity.service';
import { CreateUserIdentitiesDto } from './dto/create-user-identities.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpdateUserIdentityDto } from './dto/update-user-identity.dto';

import { SelectCollegeDto } from './dto/select-college.dto';
import { SelectSchoolDto } from './dto/select-school.dto';

import { CreateIdentityOrgItemDto } from './dto/create-identity-org.dto';
import { UpdateIdentityOrgDto } from './dto/update-identity-org.dto';

@Controller()
export class IdentityController {
    constructor(
        private readonly identityService: IdentityService,
    ) { }

    // =====================================
    // GET ALL IDENTITY TYPES
    // =====================================


    @Get('identity-types')
    async getIdentityTypes() {
        return this.identityService.getIdentityTypes();
    }

    // =====================================
    // GET CURRENT USER IDENTITIES
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('user-identities')
    async getUserIdentities(@Req() req: any) {
        const userId = req.user.userId;

        return this.identityService.getUserIdentities(userId);
    }

    // =====================================
    // SELECT USER IDENTITIES
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Post('user-identities/select')
    async createUserIdentities(
        @Req() req: any,
        @Body() dto: CreateUserIdentitiesDto,
    ) {
        return this.identityService.createUserIdentities(
            req.user.userId,
            dto.identityTypeIds,
            dto.primaryIdentityTypeId,
        );
    }

    // =====================================
    // UPDATE USER IDENTITY
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Patch('user-identities/:id')
    async updateUserIdentity(
        @Req() req: any,
        @Body() dto: UpdateUserIdentityDto,
        @Param('id') id: string,
    ) {
        const userId = req.user.userId;

        return this.identityService.updateUserIdentity(
            userId,
            Number(id),
            dto,
        );
    }

    // =====================================
    // DELETE USER IDENTITY
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Delete('user-identities/:id')
    async deleteUserIdentity(
        @Req() req: any,
        @Param('id') id: string,
    ) {
        const userId = req.user.userId;

        return this.identityService.deleteUserIdentity(
            userId,
            Number(id),
        );
    }

    // =====================================
    // SELECT USER COLLEGE
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Post('user-identities/select-college')
    async selectUserCollege(
        @Req() req: any,
        @Body() dto: SelectCollegeDto,
    ) {
        const userId = req.user.userId;

        return this.identityService.selectUserCollege(
            userId,
            dto.collegeCode,
        );
    }

    // =====================================
    // GET USER COLLEGE
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('user-identities/college')
    async getUserCollege(@Req() req: any) {
        const userId = req.user.userId;

        return this.identityService.getUserCollege(userId);
    }


    // =====================================
    // SELECT USER SCHOOL
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Post('user-identities/select-school')
    async selectUserSchool(
        @Req() req: any,
        @Body() dto: SelectSchoolDto,
    ) {
        const userId = Number(req.user.userId);

        return this.identityService.selectUserSchool(
            userId,
            dto.schoolSlug,
        );
    }


    // =====================================
    // GET USER SCHOOL
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('user-identities/school')
    async getUserSchool(@Req() req: any) {
        const userId = Number(req.user.userId);

        return this.identityService.getUserSchool(userId);
    }

    // PUBLIC GET USER COLLEGE
    @Get('college/:userId')
    async getPublicUserCollege(
        @Param('userId', ParseIntPipe) userId: number,
    ) {
        return this.identityService.getPublicUserCollege(userId);
    }

    // PUBLIC GET USER SCHOOL
    @Get('school/:userId')
    async getPublicUserSchool(
        @Param('userId', ParseIntPipe) userId: number,
    ) {
        return this.identityService.getPublicUserSchool(userId);
    }


    // =====================================
    // CREATE USER IDENTITY ORGS
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Post('user-identities/:userIdentityId/identity-orgs')
    async createIdentityOrgs(
        @Req() req: any,
        @Param('userIdentityId', ParseIntPipe) userIdentityId: number,
        @Body() dto: CreateIdentityOrgItemDto,
    ) {
        const userId = Number(req.user.userId);

        return this.identityService.createIdentityOrgs(
            userId,
            userIdentityId,
            dto,
        );
    }


    // =====================================
    // GET USER IDENTITY ORGS
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Get('user-identities/:userIdentityId/identity-orgs')
    async getIdentityOrgs(
        @Req() req: any,
        @Param('userIdentityId', ParseIntPipe) userIdentityId: number,
    ) {
        const userId = Number(req.user.userId);

        return this.identityService.getIdentityOrgs(
            userId,
            userIdentityId,
        );
    }


    // =====================================
    // UPDATE USER IDENTITY ORG
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Patch('identity-orgs/:id')
    async updateIdentityOrg(
        @Req() req: any,
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateIdentityOrgDto,
    ) {
        const userId = Number(req.user.userId);

        return this.identityService.updateIdentityOrg(
            userId,
            id,
            dto,
        );
    }


    // =====================================
    // DELETE USER IDENTITY ORG
    // =====================================

    @UseGuards(JwtAuthGuard)
    @Delete('identity-orgs/:id')
    async deleteIdentityOrg(
        @Req() req: any,
        @Param('id', ParseIntPipe) id: number,
    ) {
        const userId = Number(req.user.userId);

        return this.identityService.deleteIdentityOrg(
            userId,
            id,
        );
    }

}