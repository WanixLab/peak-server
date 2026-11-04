import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

/** หน้า "งานประเมินของฉัน" — ดึงทีละหน้าพร้อมตัวกรอง */
export class ListMyTasksDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'evaluation_type' })
  @IsOptional()
  @IsString()
  evaluation_type?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  course_id?: string;

  @ApiPropertyOptional({ enum: ['group', 'student'] })
  @IsOptional()
  @IsIn(['group', 'student'])
  target_type?: 'group' | 'student';

  @ApiPropertyOptional({
    enum: ['pending', 'draft', 'submitted'],
    description: 'ยังไม่เริ่ม / กำลังประเมิน / ส่งแล้ว',
  })
  @IsOptional()
  @IsIn(['pending', 'draft', 'submitted'])
  status?: 'pending' | 'draft' | 'submitted';
}
