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
import { CreateGroupDto, UpdateGroupDto } from './dto/save-group.dto';
import {
  GroupMemberModel,
  GroupModel,
  GroupWithMembersModel,
} from './entity/group.model';
import { GroupService } from './group.service';

@ApiTags('groups')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('groups')
export class GroupController {
  constructor(private readonly groupService: GroupService) {}

  @Get()
  @ApiPaginatedResponse(GroupModel)
  findAll(@Query() query: PaginationQueryDto) {
    return this.groupService.findAll(query);
  }

  // ต้องอยู่ก่อน :id ไม่งั้น "by-course" จะถูกจับเป็น id
  @Get('by-course/:courseId')
  @ApiServiceResponse(GroupWithMembersModel, { isArray: true })
  findByCourse(@Param('courseId', ParseUUIDPipe) courseId: string) {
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
  findMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListGroupMembersDto,
  ) {
    return this.groupService.findMembers(id, query);
  }

  @Post()
  @RequireMenuPermission(MENU_PATH.GROUP, MENU_ACTION.MANAGE)
  @ApiServiceResponse(GroupWithMembersModel)
  create(@Body() dto: CreateGroupDto, @CurrentUser() actor: AuthUser) {
    return this.groupService.create(dto, actor);
  }

  @Put(':id')
  @RequireMenuPermission(MENU_PATH.GROUP, MENU_ACTION.MANAGE)
  @ApiServiceResponse(GroupWithMembersModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGroupDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupService.update(id, dto, actor);
  }

  @Delete(':id')
  @RequireMenuPermission(MENU_PATH.GROUP, MENU_ACTION.MANAGE)
  @ApiOkResponse({ description: 'Group deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CourseScopeDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupService.remove(id, query, actor);
  }
}
