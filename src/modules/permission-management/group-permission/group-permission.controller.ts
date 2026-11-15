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
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  MENU_ACTION,
  MENU_PATH,
  PERMISSION_MENU_PATHS,
} from '../../../constants';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { CreateGroupPermissionDto } from './dto/create-group-permission.dto';
import { GroupPermissionMenusDto } from './dto/group-permission-menus.dto';
import { GroupPermissionScopesDto } from './dto/group-permission-scopes.dto';
import { GroupPermissionUsersDto } from './dto/group-permission-users.dto';
import { UpdateGroupPermissionDto } from './dto/update-group-permission.dto';
import {
  GroupMenuNodeModel,
  GroupPermissionListItemModel,
  GroupPermissionModel,
  UserPermissionModel,
} from './entity/group-permission.model';
import { GroupPermissionService } from './group-permission.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('group-permission')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('group-permission')
export class GroupPermissionController {
  constructor(
    private readonly groupPermissionService: GroupPermissionService,
  ) {}

  // --- Read ------------------------------------------------------------------
  // NOTE: route แบบ static (available-menus / me / by-user) ต้องมาก่อน :id
  // ไม่งั้น :id จะไป match คำพวกนี้แทน

  /** รายการ group permission (พร้อม users + menu tree + summary) + แบ่งหน้า/ค้นหา */
  @RequireMenuPermission(PERMISSION_MENU_PATHS, MENU_ACTION.VIEW)
  @Get()
  @ApiPaginatedResponse(GroupPermissionListItemModel)
  findAll(@Query() query: PaginationQueryDto, @CurrentUser() actor: AuthUser) {
    return this.groupPermissionService.findAll(query, actor);
  }

  /** แคตตาล็อกเมนูทั้งหมด (+ ทุก action) จัดเป็น tree ไว้ตอนตั้งสิทธิ์ */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.VIEW)
  @Get('available-menus')
  @ApiServiceResponse(GroupMenuNodeModel, { isArray: true })
  availableMenus() {
    return this.groupPermissionService.availableMenus();
  }

  /** สิทธิ์ของ user ที่ล็อกอินอยู่ (สะดวกตอน login) */
  @Get('me')
  @ApiServiceResponse(UserPermissionModel)
  myPermissions(@CurrentUser() actor: AuthUser) {
    return this.groupPermissionService.findByUserId(actor.userId);
  }

  /** สิทธิ์รวมของ user 1 คน — ไว้ให้หน้าบ้าน render เมนู */
  @RequireMenuPermission(PERMISSION_MENU_PATHS, MENU_ACTION.VIEW)
  @Get('by-user/:userId')
  @ApiServiceResponse(UserPermissionModel)
  findByUserId(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.groupPermissionService.findByUserId(userId);
  }

  /** group permission รายตัว (menu → menu function ครบถ้วน) */
  @RequireMenuPermission(PERMISSION_MENU_PATHS, MENU_ACTION.VIEW)
  @Get(':id')
  @ApiServiceResponse(GroupPermissionModel)
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.findOne(id, actor);
  }

  // --- Write: กลุ่ม ----------------------------------------------------------

  /** สร้าง group permission */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.CREATE)
  @Post()
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_CREATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  create(
    @Body() dto: CreateGroupPermissionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.create(dto, actor);
  }

  /** แก้ไข group permission */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.EDIT, {
    kind: 'groupPermission',
  })
  @Put(':id')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGroupPermissionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.update(id, dto, actor);
  }

  /** ลบ (soft delete) group permission */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.DELETE, {
    kind: 'groupPermission',
  })
  @Delete(':id')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_DELETED, { mode: 'errors' })
  @ApiOkResponse({ description: 'Group permission deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.remove(id, actor);
  }

  // --- Write: สมาชิกในกลุ่ม --------------------------------------------------

  /** เพิ่มคนเข้ากลุ่ม (append) — รับ array user id */
  @RequireMenuPermission(PERMISSION_MENU_PATHS, MENU_ACTION.CREATE)
  @Post(':id/users')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_USERS_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  addUsers(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionUsersDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.addUsers(id, dto, actor);
  }

  /** sync คนในกลุ่ม — ส่งมาเท่าไหร่ = คนในกลุ่มเท่านั้น (ที่ไม่ส่ง = เอาออก) */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.EDIT, {
    kind: 'groupPermission',
  })
  @Put(':id/users')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_USERS_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  syncUsers(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionUsersDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.syncUsers(id, dto, actor);
  }

  // --- Write: เมนู/สิทธิ์ของกลุ่ม --------------------------------------------

  /** เพิ่มเมนูเข้ากลุ่ม (append) — รับ array ของ { menu_id, menu_action_ids } */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.EDIT, {
    kind: 'groupPermission',
  })
  @Post(':id/menus')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_MENUS_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  addMenus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionMenusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.addMenus(id, dto, actor);
  }

  /** sync เมนูในกลุ่ม — ส่งมาเท่าไหร่ = สิทธิ์ในกลุ่มเท่านั้น (ที่ไม่ส่ง = เอาออก) */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.EDIT, {
    kind: 'groupPermission',
  })
  @Put(':id/menus')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_MENUS_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  syncMenus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionMenusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.syncMenus(id, dto, actor);
  }

  // --- Write: ขอบเขตข้อมูลของกลุ่ม -------------------------------------------

  /** เพิ่มขอบเขตข้อมูลเข้ากลุ่ม (append) — รับ array ของ { faculty_id, department_id } */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.EDIT, {
    kind: 'groupPermission',
  })
  @Post(':id/scopes')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_SCOPES_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  addScopes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionScopesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.addScopes(id, dto, actor);
  }

  /** sync ขอบเขตข้อมูลในกลุ่ม — ส่งมาเท่าไหร่ = ขอบเขตในกลุ่มเท่านั้น (ที่ไม่ส่ง = เอาออก) */
  @RequireMenuPermission(MENU_PATH.GROUP_PERMISSION, MENU_ACTION.EDIT, {
    kind: 'groupPermission',
  })
  @Put(':id/scopes')
  @Audit(AUDIT_EVENT.GROUP_PERMISSION_SCOPES_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(GroupPermissionModel)
  syncScopes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionScopesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.syncScopes(id, dto, actor);
  }
}
