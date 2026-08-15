import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiServiceResponse } from '../../../response';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { StatusModel } from './entity/status.model';
import { StatusService } from './status.service';

@ApiTags('statuses')
// @ApiBearerAuth()
// @UseGuards(JwtAuthGuard)
@Controller('statuses')
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  /** รายการสถานะทั้งหมดของระบบ (ไว้เลือกตอนสร้าง/แก้ไขข้อมูลที่ต้องอ้าง status_id) */
  @Get()
  @ApiServiceResponse(StatusModel, { isArray: true })
  findAll() {
    return this.statusService.findAll();
  }

  @Get(':id')
  @ApiServiceResponse(StatusModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.statusService.findOne(id);
  }
}
