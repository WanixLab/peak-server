import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';

export class SemesterModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, format: 'date', example: '2026-06-01' })
  start_date!: string;

  @ApiProperty({ type: String, format: 'date', example: '2026-10-31' })
  end_date!: string;

  @ApiProperty()
  is_active!: boolean;
}

export class AcademicTermModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'ปีการศึกษา (ค.ศ.)' })
  year!: number;

  @ApiProperty({ type: SemesterModel, isArray: true })
  semesters!: SemesterModel[];

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty()
  created_by!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  created_at!: Date | null;

  @ApiProperty({ nullable: true })
  updated_by!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updated_at!: Date | null;
}

export class PagedAcademicTermModel extends PagedResult(AcademicTermModel) {}
