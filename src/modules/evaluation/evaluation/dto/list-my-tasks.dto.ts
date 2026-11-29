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

  @ApiPropertyOptional({
    enum: ['group', 'student'],
    description: 'student = รายบุคคล (รวมผู้ใช้ที่ไม่ใช่นิสิต)',
  })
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

  @ApiPropertyOptional({
    enum: ['mine', 'all'],
    default: 'mine',
    description:
      'mine = เฉพาะงานที่ตัวเองเป็นผู้ประเมิน (ค่าเริ่มต้น), all = งานของทุกคน (ใช้ได้เฉพาะ ADMIN / SYSTEM_MANAGER — ผู้ใช้อื่นจะถูกบังคับเป็น mine)',
  })
  @IsOptional()
  @IsIn(['mine', 'all'])
  scope?: 'mine' | 'all';
}
