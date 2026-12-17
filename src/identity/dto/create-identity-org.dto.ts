import { IsOptional, IsString } from 'class-validator';

export class CreateIdentityOrgItemDto {
    @IsOptional()
    @IsString()
    identityOrgCategory?: string;

    @IsOptional()
    @IsString()
    identityOrgPlatform?: string;
}