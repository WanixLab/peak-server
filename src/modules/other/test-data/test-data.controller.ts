import { Controller, Delete, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { PurgeTestDataDto } from './dto/purge-test-data.dto';
import { TestDataService } from './test-data.service';

@ApiTags('test-data')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('test-data')
export class TestDataController {
  constructor(private readonly testDataService: TestDataService) {}

  @Get('purge/summary')
  @ApiOperation({
    summary: 'นับข้อมูลทดสอบที่จะถูกลบ (ยังไม่ลบจริง)',
  })
  summary(@Query() query: PurgeTestDataDto, @CurrentUser() actor: AuthUser) {
    return this.testDataService.summary(query.usernames, actor);
  }

  @Delete('purge')
  @ApiOperation({
    summary:
      'ลบข้อมูลที่บัญชีทดสอบสร้างและปิดแล้วออกจากฐานข้อมูลจริง พร้อม notification / session / log ของบัญชีทดสอบ',
  })
  purge(@Query() query: PurgeTestDataDto, @CurrentUser() actor: AuthUser) {
    return this.testDataService.purge(query.usernames, actor);
  }
}
