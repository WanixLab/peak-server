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
@UseGuards(JwtAuthGuard)
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  @ApiPaginatedResponse(UserModel)
  findAll(@Query() query: UserListQueryDto) {
    return this.userService.findAll(query);
  }

  @Get('types')
  @ApiServiceResponse(RefModel, { isArray: true })
  findTypes() {
    return this.userService.findTypes();
  }

  @Get(':id')
  @ApiServiceResponse(UserModel)
  findOne(@Param('id') id: string) {
    return this.userService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.USER_CREATED, { mode: 'errors' })
  @ApiServiceResponse(UserModel)
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.userService.create(dto, actor);
  }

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

  @Post(':id/reset-password')
  @Audit(AUDIT_EVENT.USER_UPDATED, { mode: 'errors' })
  resetPassword(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.resetPassword(id, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.USER_DELETED, { mode: 'errors' })
  @ApiServiceResponse(UserModel)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.remove(id, actor);
  }
}
