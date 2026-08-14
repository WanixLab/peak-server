import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { ApiServiceResponse } from '../../../response';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserModel } from './entity/user.model';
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

  @Get(':id')
  @ApiServiceResponse(UserModel)
  findOne(@Param('id') id: string) {
    return this.userService.findOne(id);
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

  @Delete(':id')
  @ApiServiceResponse(UserModel)
  remove(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.userService.remove(id, actor);
  }
}
