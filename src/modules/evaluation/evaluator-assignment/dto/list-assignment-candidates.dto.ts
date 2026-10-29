import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ListAssignmentCandidatesDto {
  @ApiProperty({
    format: 'uuid',
    description: 'รายวิชา — ผู้ถูกประเมินจะดึงจากนิสิต/กลุ่มของวิชานี้',
  })
  @IsUUID()
  course_id!: string;
}
