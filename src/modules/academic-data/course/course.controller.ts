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

@ApiTags('courses')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('courses')
export class CourseController {
  constructor(private readonly courseService: CourseService) {}

  @Get()
  @ApiPaginatedResponse(CourseModel)
  findAll(@Query() query: ListCoursesDto) {
    return this.courseService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(CourseModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.courseService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.COURSE_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.COURSE, MENU_ACTION.MANAGE)
  @ApiServiceResponse(CourseModel)
  create(@Body() dto: CreateCourseDto, @CurrentUser() actor: AuthUser) {
    return this.courseService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.COURSE_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.COURSE, MENU_ACTION.MANAGE)
  @ApiServiceResponse(CourseModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.courseService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.COURSE_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.COURSE, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Course deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.courseService.remove(id, actor);
  }
}
