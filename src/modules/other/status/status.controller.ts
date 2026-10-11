import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiServiceResponse } from '../../../response';
import { StatusModel, StatusOptionModel } from './entity/status.model';
import { StatusService } from './status.service';

@ApiTags('statuses')
// @ApiBearerAuth()
// @UseGuards(JwtAuthGuard)
@Controller('statuses')
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  /** Full status catalog; dropdowns use the minimal options endpoint. */
  @Get()
  @ApiServiceResponse(StatusModel, { isArray: true })
  findAll() {
    return this.statusService.findAll();
  }

  @Get('options')
  @ApiServiceResponse(StatusOptionModel, { isArray: true })
  findOptions() {
    return this.statusService.findOptions();
  }

  @Get(':id')
  @ApiServiceResponse(StatusModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.statusService.findOne(id);
  }
}
