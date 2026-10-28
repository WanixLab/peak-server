import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/** ระบุรายวิชาที่ทำงานด้วย — ลบกลุ่มจะลบเฉพาะสมาชิกของวิชานี้ */
export class CourseScopeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  course_id!: string;
}
