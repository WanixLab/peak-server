import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import {
  ListApplicationLogsDto,
  ListRequestLogsDto,
} from './dto/list-system-logs.dto';
import {
  PagedApplicationLogModel,
  PagedRequestLogModel,
} from './entity/system-log.model';
import { SystemLogService } from './system-log.service';

/** log ของระบบจากไฟล์ — มีข้อมูลของผู้ใช้ทุกคน จึงต้องได้สิทธิ์เมนูก่อน */
@ApiTags('system-log')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('system-log')
export class SystemLogController {
  constructor(private readonly service: SystemLogService) {}

  @Get('application')
  @RequireMenuPermission(MENU_PATH.APPLICATION_LOG, MENU_ACTION.VIEW)
  @ApiOperation({ summary: 'Application log: การทำงานและ error ของแอป' })
  @ApiServiceResponse(PagedApplicationLogModel)
  findApplicationLogs(@Query() query: ListApplicationLogsDto) {
    return this.service.findApplicationLogs(query);
  }

  @Get('request')
  @RequireMenuPermission(MENU_PATH.REQUEST_LOG, MENU_ACTION.VIEW)
  @ApiOperation({ summary: 'Request log: request ที่เข้ามา' })
  @ApiServiceResponse(PagedRequestLogModel)
  findRequestLogs(@Query() query: ListRequestLogsDto) {
    return this.service.findRequestLogs(query);
  }
}
