import { ApiProperty } from '@nestjs/swagger';
import { PagedResult } from '../../../../common/dto/pagination.dto';
import { COURSE_ASSESSMENT_TYPES } from '../dto/create-course.dto';

// อ้างอิงแบบย่อ — แนบไว้ในผลลัพธ์ของรายวิชา (module นี้ไม่ผูกกับ module อื่นโดยตรง)
export class CourseRefModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;
}

export class CourseModel {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    type: CourseRefModel,
    description: 'สาขา/ภาควิชาที่รับผิดชอบรายวิชา',
  })
  department!: CourseRefModel;

  @ApiProperty({ type: CourseRefModel })
  status!: CourseRefModel;

  @ApiProperty()
  course_code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ nullable: true })
  description!: string | null;

  @ApiProperty({
    enum: COURSE_ASSESSMENT_TYPES,
    description: 'รูปแบบการประเมินของรายวิชา',
  })
  assessment_type!: string;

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

export class CourseSummaryModel {
  @ApiProperty() total!: number;
  @ApiProperty() published!: number;
  @ApiProperty({ description: 'ประเมินเป็นกลุ่มได้ (group หรือ both)' })
  group_mode!: number;
  @ApiProperty() drafts!: number;
}

export class PagedCourseModel extends PagedResult(CourseModel) {
  @ApiProperty({ type: CourseSummaryModel })
  summary!: CourseSummaryModel;
}
