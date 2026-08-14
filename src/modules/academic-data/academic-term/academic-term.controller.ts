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
import { AcademicTermService } from './academic-term.service';
import { ListAcademicTermsDto } from './dto/list-academic-terms.dto';
import { AcademicTermModel } from './entity/academic-term.model';

@ApiTags('academic-terms')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('academic-terms')
export class AcademicTermController {
  constructor(private readonly academicTermService: AcademicTermService) {}

  @Get()
  @ApiPaginatedResponse(AcademicTermModel)
  findAll(@Query() query: ListAcademicTermsDto) {
    return this.academicTermService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(AcademicTermModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.academicTermService.findOne(id);
  }
}
