import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { MENU_ACTION, FORM_MENU_PATHS } from '../../../constants';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import {
  ApiFormResponseExample,
  TEMPLATE_RESPONSE_EXAMPLES,
} from '../docs/response-examples';
import { ListFormsDto } from '../form-builder/dto/form-builder.dto';
import { InstantiateTemplateDto } from './dto/instantiate-template.dto';
import { TemplateLibraryService } from './template-library.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('template-library')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('template-library')
export class TemplateLibraryController {
  constructor(private readonly service: TemplateLibraryService) {}

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get()
  @ApiFormResponseExample(TEMPLATE_RESPONSE_EXAMPLES.list)
  list(@Query() query: ListFormsDto, @CurrentUser() actor: AuthUser) {
    return this.service.list(query, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('summary')
  @ApiOperation({ summary: 'สรุปจำนวน template ตามสถานะการใช้งาน' })
  summary(@CurrentUser() actor: AuthUser) {
    return this.service.getSummary(actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.VIEW)
  @Get(':id')
  @ApiFormResponseExample(TEMPLATE_RESPONSE_EXAMPLES.detail)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.findOne(id, actor);
  }

  @RequireMenuPermission(FORM_MENU_PATHS, MENU_ACTION.CREATE)
  @Post(':id/instantiate')
  @Audit(AUDIT_EVENT.FORM_TEMPLATE_INSTANTIATED, { entityParam: 'newId' })
  @ApiFormResponseExample(TEMPLATE_RESPONSE_EXAMPLES.instantiated, 201)
  @ApiOperation({ summary: 'สร้าง form จริงพร้อม draft version จาก template' })
  instantiate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: InstantiateTemplateDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.service.instantiate(id, dto, actor);
  }
}
