import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

// สมาชิกกลุ่มผูกกับรายวิชาเสมอ (group_id + user_id + course_id) — คนคนเดียวกัน
// อยู่ได้หลายรายวิชาในกลุ่มเดียว จึงต้องระบุ course_id ทุกครั้งที่ถามหาสมาชิก
export class ListGroupMembersDto extends PaginationQueryDto {
  @ApiProperty({
    format: 'uuid',
    description: 'รายวิชาที่ต้องการดูสมาชิกของกลุ่มนี้ (จำเป็น)',
  })
  @IsUUID()
  course_id!: string;
}
