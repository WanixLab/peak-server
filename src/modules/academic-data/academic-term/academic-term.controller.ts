import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { AcademicTermService } from './academic-term.service';
import { CreateAcademicTermDto } from './dto/create-academic-term.dto';
import { ListAcademicTermsDto } from './dto/list-academic-terms.dto';
import { UpdateAcademicTermDto } from './dto/update-academic-term.dto';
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

  @Post()
  @ApiServiceResponse(AcademicTermModel)
  create(@Body() dto: CreateAcademicTermDto, @CurrentUser() actor: AuthUser) {
    return this.academicTermService.create(dto, actor);
  }

  @Put(':id')
  @ApiServiceResponse(AcademicTermModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAcademicTermDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.academicTermService.update(id, dto, actor);
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Academic term deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.academicTermService.remove(id, actor);
  }
}
