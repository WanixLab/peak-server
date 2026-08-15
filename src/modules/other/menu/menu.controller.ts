import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiServiceResponse } from '../../../response';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuTreeDto } from './dto/menu-tree.dto';
import { MenuModel, MenuTreeNodeModel } from './entity/menu.model';
import { MenuService } from './menu.service';

@ApiTags('menus')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('menus')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  /** รายการเมนูทั้งหมด (tree: เมนูหลัก + เมนูย่อยใน children) + ค้นหา */
  @Get()
  @ApiServiceResponse(MenuTreeNodeModel, { isArray: true })
  findAll(@Query() query: MenuTreeDto) {
    return this.menuService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(MenuModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.menuService.findOne(id);
  }
}
