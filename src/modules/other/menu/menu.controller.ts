import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { ApiServiceResponse } from '../../../response';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { ListMenusDto } from './dto/list-menus.dto';
import { MenuModel } from './entity/menu.model';
import { MenuService } from './menu.service';

@ApiTags('menus')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('menus')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  /** เมนูทั้งหมดของระบบ (รายการแบน + parent_id) */
  @Get()
  @ApiPaginatedResponse(MenuModel)
  findAll(@Query() query: ListMenusDto) {
    return this.menuService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(MenuModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.menuService.findOne(id);
  }
}
