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
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { AcademicTermService } from './academic-term.service';
import { CreateAcademicTermDto } from './dto/create-academic-term.dto';
import { ListAcademicTermsDto } from './dto/list-academic-terms.dto';
import { UpdateAcademicTermDto } from './dto/update-academic-term.dto';
import { AcademicTermModel } from './entity/academic-term.model';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('academic-terms')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('academic-terms')
export class AcademicTermController {
  constructor(private readonly academicTermService: AcademicTermService) {}

  @Get()
  @ApiPaginatedResponse(AcademicTermModel)
  findAll(@Query() query: ListAcademicTermsDto) {
    return this.academicTermService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(AcademicTermModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.academicTermService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.ACADEMIC_TERM_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ACADEMIC_TERM, MENU_ACTION.MANAGE)
  @ApiOperation({
    summary: '/academic-terms',
    description: 'สร้างปีการศึกษาพร้อมภาคเรียน',
  })
  @ApiServiceResponse(AcademicTermModel)
  create(@Body() dto: CreateAcademicTermDto, @CurrentUser() actor: AuthUser) {
    return this.academicTermService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.ACADEMIC_TERM_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ACADEMIC_TERM, MENU_ACTION.MANAGE)
  @ApiOperation({
    summary: '/academic-terms/{id}',
    description:
      'แก้ไขปีการศึกษา — ไม่ส่ง semesters = คงภาคเรียนเดิม; ส่ง semesters = sync ทั้งชุด (มี id = แก้, ไม่มี id = เพิ่ม, ภาคเรียนเดิมที่ไม่ส่ง = soft delete)',
  })
  @ApiServiceResponse(AcademicTermModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAcademicTermDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.academicTermService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.ACADEMIC_TERM_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ACADEMIC_TERM, MENU_ACTION.MANAGE)
  @ApiOperation({
    summary: '/academic-terms/{id}',
    description: 'ลบปีการศึกษาพร้อมภาคเรียนทั้งหมด (soft delete)',
  })
  @ApiOkResponse({ description: 'Academic term deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.academicTermService.remove(id, actor);
  }
}
