import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ArrayMinSize,
} from 'class-validator';

export class UpdateProfileDto {

  // =====================================
  // FULL NAME
  // =====================================

  @IsOptional()
  @IsString()
  @Length(2, 50)
  name?: string;

  // =====================================
  // USERNAME
  // =====================================

  @IsOptional()
  @IsString()
  @Length(3, 30)
  @Matches(/^[a-z0-9_]+$/)
  username?: string;

  // =====================================
  // AVATAR URL
  // =====================================

  @IsOptional()
  @IsString()
  avatarUrl?: string;

  // =====================================
  // COUNTRY CODE
  // =====================================

  @IsOptional()
  @IsString()
  @Length(2, 2)
  @Matches(/^[A-Z]{2}$/)
  countryCode?: string;

  // =====================================
  // AGE RANGE
  // =====================================

  @IsOptional()
  @IsString()
  @MaxLength(20)
  ageRange?: string;

  // =====================================
  // IDENTITY TYPES
  // =====================================

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  identityTypeIds?: number[];

  @IsOptional()
  @IsInt()
  primaryIdentityTypeId?: number;
}