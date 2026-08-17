import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { ApiServiceResponse } from '../../../response';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { RefModel, UserModel } from './entity/user.model';
import { UserService } from './user.service';

@ApiTags('user')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get()
  @ApiServiceResponse(UserModel, { isArray: true })
  findAll() {
    return this.userService.findAll();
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
  @ApiServiceResponse(UserModel)
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.userService.create(dto, actor);
  }

  @Put(':id')
  @ApiServiceResponse(UserModel)
  update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.userService.update(id, dto, actor);
  }

  @Post(':id/reset-password')
  resetPassword(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.resetPassword(id, actor);
  }

  @Delete(':id')
  @ApiServiceResponse(UserModel)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.remove(id, actor);
  }
}
