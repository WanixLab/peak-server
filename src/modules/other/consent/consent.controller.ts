import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Ip,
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
import { ConsentService } from './consent.service';
import {
  ConsentResponseQueryDto,
  ConsentTopicQueryDto,
  CreateConsentTopicDto,
  SubmitConsentsDto,
  UpdateConsentTopicDto,
} from './dto/consent-topic.dto';
import {
  ConsentResponseModel,
  ConsentTopicModel,
  PendingConsentModel,
} from './entity/consent.model';

/** ผู้ดูแลจัดการหัวข้อความยินยอม — เมนู /settings/consent */
@ApiTags('consents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('consent-topics')
export class ConsentTopicController {
  constructor(private readonly consentService: ConsentService) {}

  @Get()
  @RequireMenuPermission(MENU_PATH.CONSENT, MENU_ACTION.VIEW)
  @ApiPaginatedResponse(ConsentTopicModel)
  findAll(@Query() query: ConsentTopicQueryDto) {
    return this.consentService.findAll(query);
  }

  // ต้องประกาศก่อน ':id'
  @Get('responses')
  @RequireMenuPermission(MENU_PATH.CONSENT, MENU_ACTION.VIEW)
  @ApiOperation({
    summary: 'ใครให้ความยินยอมอะไรบ้าง (คำตอบล่าสุดต่อคนต่อหัวข้อ)',
  })
  @ApiPaginatedResponse(ConsentResponseModel)
  findResponses(@Query() query: ConsentResponseQueryDto) {
    return this.consentService.findResponses(query);
  }

  @Get(':id')
  @RequireMenuPermission(MENU_PATH.CONSENT, MENU_ACTION.VIEW)
  @ApiServiceResponse(ConsentTopicModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.consentService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.CONSENT_TOPIC_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.CONSENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(ConsentTopicModel)
  create(@Body() dto: CreateConsentTopicDto, @CurrentUser() actor: AuthUser) {
    return this.consentService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.CONSENT_TOPIC_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.CONSENT, MENU_ACTION.MANAGE)
  @ApiServiceResponse(ConsentTopicModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateConsentTopicDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.consentService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.CONSENT_TOPIC_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.CONSENT, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Consent topic deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.consentService.remove(id, actor);
  }
}

/** ความยินยอมของผู้ใช้ที่ล็อกอินอยู่ — ทุกคนเรียกได้ ไม่ขึ้นกับเมนู */
@ApiTags('consents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me/consents')
export class MyConsentController {
  constructor(private readonly consentService: ConsentService) {}

  @Get('pending')
  @ApiOperation({ summary: 'หัวข้อที่ต้องตอบก่อนใช้งานระบบ' })
  @ApiServiceResponse(PendingConsentModel, { isArray: true })
  pending(@CurrentUser() actor: AuthUser) {
    return this.consentService.findPending(actor);
  }

  @Post()
  @ApiOperation({ summary: 'บันทึกคำตอบความยินยอม' })
  @ApiOkResponse({ description: 'Consents saved successfully' })
  submit(
    @Body() dto: SubmitConsentsDto,
    @CurrentUser() actor: AuthUser,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.consentService.submit(dto, actor, { ip, userAgent });
  }
}
