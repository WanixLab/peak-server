import { ApiProperty } from '@nestjs/swagger';

export class DashboardOptionModel {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;
}

export class DashboardFilterOptionsModel {
  @ApiProperty({ type: [DashboardOptionModel] })
  faculties!: DashboardOptionModel[];
}

/** KPI ด้านบนและโดนัทสถานะงาน */
export class DashboardKpiModel {
  @ApiProperty({ description: 'เวลาที่คำนวณ (เวลาไทย)' })
  generated_at!: Date;

  @ApiProperty({ description: 'จำนวนงานมอบหมายที่ผ่านตัวกรอง' })
  assignment_count!: number;

  @ApiProperty() total!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() in_progress!: number;
  @ApiProperty() waiting!: number;
  @ApiProperty() pending!: number;
  @ApiProperty({ description: 'task ค้างของงานที่เลยกำหนด' })
  overdue!: number;
  @ApiProperty({ description: 'task ค้างของงานที่ครบกำหนดใน 7 วัน' })
  due_soon!: number;
  @ApiProperty({ description: 'เปอร์เซ็นต์เสร็จ (0-100)' })
  progress!: number;
}

export class DashboardWeeklyPointModel {
  @ApiProperty({ description: 'วันจันทร์ของสัปดาห์' })
  week_start!: Date;
  @ApiProperty() started!: number;
  @ApiProperty() submitted!: number;
}

export class DashboardTimelineItemModel {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() course_code!: string;
  @ApiProperty() status_code!: string;
  @ApiProperty() start_at!: Date;
  @ApiProperty() due_at!: Date;
  @ApiProperty({ description: 'วันที่เหลือถึงกำหนด (ติดลบ = เลยกำหนด)' })
  days!: number;
}

export class DashboardUrgentItemModel {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() course_code!: string;
  @ApiProperty() days!: number;
  @ApiProperty() total!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() pending!: number;
}

export class DashboardCourseProgressModel {
  @ApiProperty() course_id!: string;
  @ApiProperty() course_code!: string;
  @ApiProperty() course_name!: string;
  @ApiProperty() total!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() percent!: number;
}

export class DashboardWorkloadModel {
  @ApiProperty() user_id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() waiting!: number;
  @ApiProperty() in_progress!: number;
  @ApiProperty() completed!: number;
}

/** ผลแบบแบ่งหน้า: items เฉพาะหน้าที่ขอ */
export class DashboardPageModel<T> {
  items!: T[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() size!: number;
}

export class DashboardTimelinePageModel extends DashboardPageModel<DashboardTimelineItemModel> {
  @ApiProperty({ type: [DashboardTimelineItemModel] })
  declare items: DashboardTimelineItemModel[];
  @ApiProperty({
    description: 'ช่วงวันที่ของทุกหน้า (แกน X เดียวกัน)',
    nullable: true,
  })
  range_start!: Date | null;
  @ApiProperty({ nullable: true })
  range_end!: Date | null;
  @ApiProperty({ description: 'ตอนนี้ (เวลาไทย) สำหรับเส้น "วันนี้"' })
  now!: Date;
}

export class DashboardUrgentPageModel extends DashboardPageModel<DashboardUrgentItemModel> {
  @ApiProperty({ type: [DashboardUrgentItemModel] })
  declare items: DashboardUrgentItemModel[];
}

export class DashboardCoursePageModel extends DashboardPageModel<DashboardCourseProgressModel> {
  @ApiProperty({ type: [DashboardCourseProgressModel] })
  declare items: DashboardCourseProgressModel[];
}

export class DashboardWorkloadPageModel extends DashboardPageModel<DashboardWorkloadModel> {
  @ApiProperty({ type: [DashboardWorkloadModel] })
  declare items: DashboardWorkloadModel[];
  @ApiProperty({ description: 'จำนวนงานรวมสูงสุดต่อคนของทุกหน้า (สเกลแกน X)' })
  max!: number;
}
