import { Body, Controller, Get, Headers, Ip, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiServiceResponse } from '../../../response';
import { CreateSupportRequestDto } from './dto/create-support-request.dto';
import {
  SupportChannelModel,
  SupportRequestReceiptModel,
} from './entity/support.model';
import { SupportService } from './support.service';

/** ศูนย์ช่วยเหลือ (/help) — เปิดสาธารณะ เพราะผู้ใช้อาจเข้าสู่ระบบไม่ได้ */
@ApiTags('support')
@Controller('support')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Get('channels')
  @ApiOperation({ summary: 'ช่องทางติดต่อทีม Support ที่เปิดแสดง' })
  @ApiServiceResponse(SupportChannelModel, { isArray: true })
  findChannels() {
    return this.supportService.findChannels();
  }

  // จำกัดจำนวนครั้งต่อ IP กันการส่งสแปม
  @Post('requests')
  @Throttle({ default: { limit: 10, ttl: 15 * 60 * 1000 } })
  @ApiOperation({ summary: 'ส่งคำขอความช่วยเหลือ' })
  @ApiServiceResponse(SupportRequestReceiptModel)
  createRequest(
    @Body() dto: CreateSupportRequestDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent?: string,
  ) {
    return this.supportService.createRequest(dto, { ip, userAgent });
  }
}
