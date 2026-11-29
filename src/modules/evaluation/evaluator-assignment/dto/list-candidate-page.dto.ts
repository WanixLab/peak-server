import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../../common/dto/pagination.dto';

const toList = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map(String)
    : typeof value === 'string' && value
      ? value
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : undefined;

/** ผู้ประเมิน/ผู้ถูกประเมินของรายวิชา แบบแบ่งหน้า (ตารางเลือกในขั้นที่ 2) */
export class ListCandidatePageDto extends PaginationQueryDto {
  @ApiProperty({ format: 'uuid', description: 'รายวิชา' })
  @IsUUID()
  course_id!: string;

  @ApiPropertyOptional({
    description:
      'key ที่เลือกไว้ คั่นด้วย comma (ผู้ประเมิน = users.id, ผู้ถูกประเมิน = `student:<id>` หรือ `group:<id>`)',
  })
  @IsOptional()
  @Transform(toList)
  @IsArray()
  @IsString({ each: true })
  selected?: string[];

  @ApiPropertyOptional({
    enum: ['only', 'exclude'],
    description:
      'only = เฉพาะที่อยู่ใน selected, exclude = ไม่เอาที่อยู่ใน selected',
  })
  @IsOptional()
  @IsIn(['only', 'exclude'])
  selection?: 'only' | 'exclude';

  @ApiPropertyOptional({
    enum: ['student', 'group', 'user'],
    description: 'ผู้ถูกประเมินเท่านั้น',
  })
  @IsOptional()
  @IsIn(['student', 'group', 'user'])
  type?: 'student' | 'group' | 'user';

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'กรองตามประเภทผู้ใช้ (user_types.id)',
  })
  @IsOptional()
  @IsUUID()
  user_type_id?: string;
}
