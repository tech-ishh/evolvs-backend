import { IsNotEmpty, IsString } from 'class-validator';

export class SelectCollegeDto {
    @IsNotEmpty()
    @IsString()
    collegeCode: string;
}