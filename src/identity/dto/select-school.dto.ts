
import { IsNotEmpty, IsString } from 'class-validator';

export class SelectSchoolDto {
    @IsNotEmpty()
    @IsString()
    schoolSlug: string;
}
