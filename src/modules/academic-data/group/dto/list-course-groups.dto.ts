import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

/** หน้ากลุ่ม/ทีม — กลุ่มของรายวิชาเดียว หรือทุกรายวิชาที่ประเมินเป็นกลุ่มได้ (ไม่ส่ง course_id) */
export class ListCourseGroupsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  course_id?: string;
}
