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
import {
  ApiPaginatedResponse,
  PaginationQueryDto,
} from '../../../common/dto/pagination.dto';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { CreateFacultyDto } from './dto/create-faculty.dto';
import { UpdateFacultyDto } from './dto/update-faculty.dto';
import { FacultyWithDepartmentsModel } from './entity/faculty-with-departments.model';
import { FacultyModel } from './entity/faculty.model';
import { OrganizationSummaryModel } from './entity/organization-summary.model';
import { FacultyService } from './faculty.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('faculties')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('faculties')
export class FacultyController {
  constructor(
    private readonly facultyService: FacultyService,
    private readonly access: AccessScopeService,
  ) {}

  @Get()
  @ApiPaginatedResponse(FacultyModel)
  findAll(@Query() query: PaginationQueryDto) {
    return this.facultyService.findAll(query);
  }

  // ต้องประกาศก่อน ':id' ไม่งั้น 'with-departments' จะถูกจับเป็น id
  @Get('with-departments')
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.VIEW)
  @ApiOperation({
    summary: '/faculties/with-departments',
    description:
      'คณะทั้งหมดพร้อมภาควิชา (departments เป็น [] เมื่อคณะยังไม่มีภาควิชา)',
  })
  @ApiServiceResponse(FacultyWithDepartmentsModel, { isArray: true })
  async findAllWithDepartments(@CurrentUser() actor: AuthUser) {
    return this.facultyService.findAllWithDepartments(
      await this.access.academicScope(actor),
    );
  }

  @Get('with-departments/summary')
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.VIEW)
  @ApiOperation({
    summary: '/faculties/with-departments/summary',
    description: 'ยอดนักศึกษาและรายวิชารวม พร้อมยอดแยกรายภาควิชา',
  })
  @ApiServiceResponse(OrganizationSummaryModel)
  async summary(@CurrentUser() actor: AuthUser) {
    return this.facultyService.summary(await this.access.academicScope(actor));
  }

  @Get(':id')
  @ApiServiceResponse(FacultyModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.facultyService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.FACULTY_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.CREATE)
  @ApiServiceResponse(FacultyModel)
  async create(@Body() dto: CreateFacultyDto, @CurrentUser() actor: AuthUser) {
    await this.access.assertFullAcademicScope(actor);
    return this.facultyService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.FACULTY_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.EDIT, {
    kind: 'faculty',
  })
  @ApiServiceResponse(FacultyModel)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFacultyDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertFullAcademicScope(actor);
    return this.facultyService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.FACULTY_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.DELETE, {
    kind: 'faculty',
  })
  @ApiOkResponse({ description: 'Faculty deleted successfully' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertFullAcademicScope(actor);
    return this.facultyService.remove(id, actor);
  }
}
