import {
  NotFoundException,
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
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { CourseService } from './course.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { ListCoursesDto } from './dto/list-courses.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { CourseModel } from './entity/course.model';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';
import { AccessScopeService } from '../../authentication/access/access-scope.service';

@ApiTags('courses')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('courses')
export class CourseController {
  constructor(
    private readonly courseService: CourseService,
    private readonly access: AccessScopeService,
  ) {}

  /** รายวิชาต้องอยู่ในภาควิชาตามขอบเขตกลุ่มสิทธิ์ (นอกขอบเขต = 404) */
  private async assertCourseInScope(id: string, actor: AuthUser) {
    const scope = await this.access.academicScope(actor);
    if (!scope) return scope;
    const departmentId = await this.courseService.departmentOf(id);
    if (!departmentId || !scope.includes(departmentId)) {
      throw new NotFoundException('Course not found');
    }
    return scope;
  }

  @Get()
  @ApiPaginatedResponse(CourseModel)
  async findAll(
    @Query() query: ListCoursesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.courseService.findAll(
      query,
      await this.access.academicScope(actor),
    );
  }

  @Get(':id')
  @ApiServiceResponse(CourseModel)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.assertCourseInScope(id, actor);
    return this.courseService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.COURSE_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.COURSE, MENU_ACTION.CREATE)
  @ApiServiceResponse(CourseModel)
  async create(@Body() dto: CreateCourseDto, @CurrentUser() actor: AuthUser) {
    this.access.assertDepartmentInScope(
      await this.access.academicScope(actor),
      dto.department_id,
    );
    return this.courseService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.COURSE_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.COURSE, MENU_ACTION.EDIT, { kind: 'course' })
  @ApiServiceResponse(CourseModel)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const scope = await this.assertCourseInScope(id, actor);
    if (dto.department_id) {
      this.access.assertDepartmentInScope(scope, dto.department_id);
    }
    return this.courseService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.COURSE_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.COURSE, MENU_ACTION.DELETE, {
    kind: 'course',
  })
  @ApiOkResponse({ description: 'Course deleted successfully' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.assertCourseInScope(id, actor);
    return this.courseService.remove(id, actor);
  }
}
