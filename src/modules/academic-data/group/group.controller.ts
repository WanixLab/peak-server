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
import {
  ApiPaginatedResponse,
  PaginationQueryDto,
} from '../../../common/dto/pagination.dto';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { CourseScopeDto } from './dto/course-scope.dto';
import { ListGroupMembersDto } from './dto/list-group-members.dto';
import { ListGroupTeamMembersDto } from './dto/list-team-members.dto';
import { MemberPreviewsQueryDto } from './dto/member-previews.dto';
import { CreateGroupDto, UpdateGroupDto } from './dto/save-group.dto';
import {
  GroupMemberModel,
  GroupMemberPreviewModel,
  GroupModel,
  GroupWithMembersModel,
  PagedCourseGroupsModel,
} from './entity/group.model';
import { PagedTeamMembersModel } from './entity/team-member.model';
import { GroupService } from './group.service';
import { ListCourseGroupsDto } from './dto/list-course-groups.dto';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

import { AccessScopeService } from '../../authentication/access/access-scope.service';
@ApiTags('groups')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('groups')
export class GroupController {
  constructor(
    private readonly groupService: GroupService,
    private readonly access: AccessScopeService,
  ) {}

  @Get()
  @ApiPaginatedResponse(GroupModel)
  async findAll(
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupService.findAll(
      query,
      await this.access.academicScope(actor),
    );
  }

  /** หน้ากลุ่ม/ทีม — ดึงทีละหน้า */
  @Get('course-groups')
  @ApiServiceResponse(PagedCourseGroupsModel)
  async findCourseGroups(
    @Query() query: ListCourseGroupsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupService.findCourseGroups(
      query,
      await this.access.academicScope(actor),
    );
  }

  /** avatar สมาชิกของหลายกลุ่ม (หน้ารายละเอียดนักศึกษา) — ส่งแค่ไม่กี่คนพร้อมจำนวนรวม */
  @Get('member-previews')
  @ApiServiceResponse(GroupMemberPreviewModel, { isArray: true })
  async findMemberPreviews(
    @Query() query: MemberPreviewsQueryDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupService.findMemberPreviews(
      query,
      await this.access.academicScope(actor),
    );
  }

  // ต้องอยู่ก่อน :id ไม่งั้น "by-course" จะถูกจับเป็น id
  @Get('by-course/:courseId')
  @ApiServiceResponse(GroupWithMembersModel, { isArray: true })
  async findByCourse(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourseInAcademicScope(courseId, actor);
    return this.groupService.findByCourse(courseId);
  }

  @Get(':id')
  @ApiServiceResponse(GroupModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.groupService.findOne(id);
  }

  // สมาชิกกลุ่มเป็นความสัมพันธ์ many-to-many กับรายวิชา จึงอยู่เป็น endpoint ย่อย
  // ใต้ path เดิม ไม่แยกเป็นโมดูลใหม่
  @Get(':id/members')
  @ApiPaginatedResponse(GroupMemberModel)
  async findMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListGroupMembersDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourseInAcademicScope(query.course_id, actor);
    return this.groupService.findMembers(id, query);
  }

  /** สมาชิกของกลุ่มพร้อมรหัสนักศึกษา ทีละหน้า — หน้ารายละเอียดกลุ่ม */
  @Get(':id/team-members')
  @ApiServiceResponse(PagedTeamMembersModel)
  async findTeamMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListGroupTeamMembersDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourseInAcademicScope(query.course_id, actor);
    return this.groupService.findTeamMembers(id, query);
  }

  @Post()
  @Audit(AUDIT_EVENT.GROUP_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.GROUP, MENU_ACTION.MANAGE)
  @ApiServiceResponse(GroupWithMembersModel)
  async create(@Body() dto: CreateGroupDto, @CurrentUser() actor: AuthUser) {
    await this.access.assertCourseInAcademicScope(dto.course_id, actor);
    return this.groupService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.GROUP_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.GROUP, MENU_ACTION.MANAGE)
  @ApiServiceResponse(GroupWithMembersModel)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGroupDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourseInAcademicScope(dto.course_id, actor);
    return this.groupService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.GROUP_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.GROUP, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Group deleted successfully' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CourseScopeDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertCourseInAcademicScope(query.course_id, actor);
    return this.groupService.remove(id, query, actor);
  }
}
