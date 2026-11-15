import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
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
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { ApiServiceResponse } from '../../../response';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListQueryDto } from './dto/user-list-query.dto';
import { RefModel, UserModel } from './entity/user.model';
import { UserService } from './user.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

@ApiTags('user')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  // หน้ากลุ่ม/ทีม และกลุ่มสิทธิ์ใช้เลือกผู้ใช้ด้วย
  @RequireMenuPermission(
    [...PERMISSION_MENU_PATHS, MENU_PATH.GROUP],
    MENU_ACTION.VIEW,
  )
  @Get()
  @ApiPaginatedResponse(UserModel)
  findAll(@Query() query: UserListQueryDto, @CurrentUser() actor: AuthUser) {
    return this.userService.findAll(query, actor);
  }

  @Get('types')
  @ApiServiceResponse(RefModel, { isArray: true })
  findTypes() {
    return this.userService.findTypes();
  }

  @RequireMenuPermission(MENU_PATH.USER, MENU_ACTION.VIEW)
  @Get(':id')
  @ApiServiceResponse(UserModel)
  findOne(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.findOne(id, actor);
  }

  @RequireMenuPermission(MENU_PATH.USER, MENU_ACTION.CREATE)
  @Post()
  @Audit(AUDIT_EVENT.USER_CREATED, { mode: 'errors' })
  @ApiServiceResponse(UserModel)
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.userService.create(dto, actor);
  }

  @RequireMenuPermission(MENU_PATH.USER, MENU_ACTION.EDIT, { kind: 'user' })
  @Put(':id')
  @Audit(AUDIT_EVENT.USER_UPDATED, { mode: 'errors' })
  @ApiServiceResponse(UserModel)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.userService.update(id, dto, actor);
  }

  @RequireMenuPermission(MENU_PATH.USER, MENU_ACTION.EDIT, { kind: 'user' })
  @Post(':id/reset-password')
  @Audit(AUDIT_EVENT.USER_UPDATED, { mode: 'errors' })
  resetPassword(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.resetPassword(id, actor);
  }

  @RequireMenuPermission(MENU_PATH.USER, MENU_ACTION.DELETE, { kind: 'user' })
  @Delete(':id')
  @Audit(AUDIT_EVENT.USER_DELETED, { mode: 'errors' })
  @ApiServiceResponse(UserModel)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.remove(id, actor);
  }
}
