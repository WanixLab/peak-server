import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { AUDIT_EVENT, MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import {
  CreateSupportChannelDto,
  SupportChannelQueryDto,
  UpdateSupportChannelDto,
} from './dto/support-channel.dto';
import {
  SupportRequestQueryDto,
  UpdateSupportRequestDto,
} from './dto/support-request.dto';
import {
  PagedSupportRequestModel,
  SupportChannelAdminModel,
  SupportRequestModel,
} from './entity/support.model';
import { SupportAdminService } from './support-admin.service';

/** ผู้ดูแลจัดการคำขอความช่วยเหลือ — เมนู /settings/support */
@ApiTags('support')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('support-requests')
export class SupportRequestAdminController {
  constructor(private readonly service: SupportAdminService) {}

  @Get()
  @RequireMenuPermission(MENU_PATH.SUPPORT, MENU_ACTION.VIEW)
  @ApiOperation({ summary: 'รายการคำขอ พร้อมจำนวนแยกตามสถานะ' })
  @ApiServiceResponse(PagedSupportRequestModel)
  findAll(@Query() query: SupportRequestQueryDto) {
    return this.service.findRequests(query);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.SUPPORT_REQUEST_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.SUPPORT, MENU_ACTION.MANAGE)
  @ApiOperation({ summary: 'เปลี่ยนสถานะหรือบันทึกภายในของคำขอ' })
  @ApiServiceResponse(SupportRequestModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupportRequestDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateRequest(id, dto, actor);
  }
}

/** ผู้ดูแลจัดการช่องทางติดต่อ — เมนู /settings/support */
@ApiTags('support')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('support-channels')
export class SupportChannelAdminController {
  constructor(private readonly service: SupportAdminService) {}

  @Get()
  @RequireMenuPermission(MENU_PATH.SUPPORT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(SupportChannelAdminModel)
  findAll(@Query() query: SupportChannelQueryDto) {
    return this.service.findChannels(query);
  }

  @Get(':id')
  @RequireMenuPermission(MENU_PATH.SUPPORT, MENU_ACTION.VIEW)
  @ApiServiceResponse(SupportChannelAdminModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.findChannel(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.SUPPORT_CHANNEL_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.SUPPORT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(SupportChannelAdminModel)
  create(@Body() dto: CreateSupportChannelDto, @CurrentUser() actor: AuthUser) {
    return this.service.createChannel(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.SUPPORT_CHANNEL_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.SUPPORT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(SupportChannelAdminModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupportChannelDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.updateChannel(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.SUPPORT_CHANNEL_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.SUPPORT, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Support channel deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.removeChannel(id, actor);
  }
}
