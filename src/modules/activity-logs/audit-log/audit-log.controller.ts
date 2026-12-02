import {
  Controller,
  Delete,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { AuditLogService } from './audit-log.service';
import { ListAuditLogsDto } from './dto/list-audit-logs.dto';
import { PurgeLogsDto } from './dto/purge-logs.dto';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';

@ApiTags('audit-log')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('audit-log')
export class AuditLogController {
  constructor(private readonly auditLogService: AuditLogService) {}

  // 1) รายการทั้งหมด + filter + แบ่งหน้า
  // GET /audit-log?page=0&page_size=20&module_code=USER&action_type=UPDATE&search=...
  @Get()
  findAll(@Query() query: ListAuditLogsDto, @CurrentUser() actor: AuthUser) {
    return this.auditLogService.findAll(query, actor);
  }

  // แคตตาล็อก event/module (code + ชื่ออังกฤษ) — ให้หน้าบ้านทำ dropdown/แสดงชื่อ
  // NOTE: ต้องอยู่ก่อน :id
  @Get('events')
  catalog() {
    return this.auditLogService.catalog();
  }

  // เครื่องมือ dev: นับ/ลบ log ตามช่วงเวลา (ADMIN เท่านั้น) — ต้องอยู่ก่อน :id
  // GET /audit-log/purge/summary?from=...&to=...
  @Get('purge/summary')
  purgeSummary(@Query() query: PurgeLogsDto, @CurrentUser() actor: AuthUser) {
    return this.auditLogService.purgeSummary(query, actor);
  }

  // DELETE /audit-log/purge?from=...&to=...&target=audit|auth|all
  @Delete('purge')
  purge(@Query() query: PurgeLogsDto, @CurrentUser() actor: AuthUser) {
    return this.auditLogService.purge(query, actor);
  }

  // 3) ประวัติของ record หนึ่ง ๆ (timeline)
  // GET /audit-log/entity/user/<userId>
  // NOTE: ต้องประกาศก่อน :id ไม่งั้น 'entity' จะถูกจับเป็น :id
  @Get('entity/:entityType/:entityId')
  findByEntity(
    @Param('entityType') entityType: string,
    @Param('entityId') entityId: string,
    @Query() query: ListAuditLogsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.auditLogService.findByEntity(
      entityType,
      entityId,
      query,
      actor,
    );
  }

  // 4) กิจกรรมของผู้กระทำคนหนึ่ง
  // GET /audit-log/actor/<actorId>
  @Get('actor/:actorId')
  findByActor(
    @Param('actorId') actorId: string,
    @Query() query: ListAuditLogsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.auditLogService.findByActor(actorId, query, actor);
  }

  // 2) รายละเอียด log 1 รายการ (พร้อม field ที่เปลี่ยน)
  // GET /audit-log/<id>
  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.auditLogService.findOne(id, actor);
  }
}
