
import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class SelectCollegeDto {
    @IsNotEmpty()
    @IsString()
    @IsUUID()
    collegeId: string;
}
