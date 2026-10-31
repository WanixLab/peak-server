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

@ApiTags('group-permission')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('group-permission')
export class GroupPermissionController {
  constructor(
    private readonly groupPermissionService: GroupPermissionService,
  ) {}

  // --- Read ------------------------------------------------------------------
  // NOTE: route แบบ static (available-menus / me / by-user) ต้องมาก่อน :id
  // ไม่งั้น :id จะไป match คำพวกนี้แทน

  /** รายการ group permission (พร้อม users + menu tree + summary) + แบ่งหน้า/ค้นหา */
  @Get()
  @ApiPaginatedResponse(GroupPermissionListItemModel)
  findAll(@Query() query: PaginationQueryDto) {
    return this.groupPermissionService.findAll(query);
  }

  /** แคตตาล็อกเมนูทั้งหมด (+ ทุก action) จัดเป็น tree ไว้ตอนตั้งสิทธิ์ */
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
  @Get('by-user/:userId')
  @ApiServiceResponse(UserPermissionModel)
  findByUserId(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.groupPermissionService.findByUserId(userId);
  }

  /** group permission รายตัว (menu → menu function ครบถ้วน) */
  @Get(':id')
  @ApiServiceResponse(GroupPermissionModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.groupPermissionService.findOne(id);
  }

  // --- Write: กลุ่ม ----------------------------------------------------------

  /** สร้าง group permission */
  @Post()
  @ApiServiceResponse(GroupPermissionModel)
  create(
    @Body() dto: CreateGroupPermissionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.create(dto, actor);
  }

  /** แก้ไข group permission */
  @Put(':id')
  @ApiServiceResponse(GroupPermissionModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateGroupPermissionDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.update(id, dto, actor);
  }

  /** ลบ (soft delete) group permission */
  @Delete(':id')
  @ApiOkResponse({ description: 'Group permission deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.remove(id, actor);
  }

  // --- Write: สมาชิกในกลุ่ม --------------------------------------------------

  /** เพิ่มคนเข้ากลุ่ม (append) — รับ array user id */
  @Post(':id/users')
  @ApiServiceResponse(GroupPermissionModel)
  addUsers(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionUsersDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.addUsers(id, dto, actor);
  }

  /** sync คนในกลุ่ม — ส่งมาเท่าไหร่ = คนในกลุ่มเท่านั้น (ที่ไม่ส่ง = เอาออก) */
  @Put(':id/users')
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
  @Post(':id/menus')
  @ApiServiceResponse(GroupPermissionModel)
  addMenus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionMenusDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.addMenus(id, dto, actor);
  }

  /** sync เมนูในกลุ่ม — ส่งมาเท่าไหร่ = สิทธิ์ในกลุ่มเท่านั้น (ที่ไม่ส่ง = เอาออก) */
  @Put(':id/menus')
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
  @Post(':id/scopes')
  @ApiServiceResponse(GroupPermissionModel)
  addScopes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionScopesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.addScopes(id, dto, actor);
  }

  /** sync ขอบเขตข้อมูลในกลุ่ม — ส่งมาเท่าไหร่ = ขอบเขตในกลุ่มเท่านั้น (ที่ไม่ส่ง = เอาออก) */
  @Put(':id/scopes')
  @ApiServiceResponse(GroupPermissionModel)
  syncScopes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GroupPermissionScopesDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.groupPermissionService.syncScopes(id, dto, actor);
  }
}
