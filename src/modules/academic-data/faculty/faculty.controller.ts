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
import {
  ApiPaginatedResponse,
  PaginationQueryDto,
} from '../../../common/dto/pagination.dto';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { CreateFacultyDto } from './dto/create-faculty.dto';
import { UpdateFacultyDto } from './dto/update-faculty.dto';
import { FacultyWithDepartmentsModel } from './entity/faculty-with-departments.model';
import { FacultyModel } from './entity/faculty.model';
import { FacultyService } from './faculty.service';

@ApiTags('faculties')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('faculties')
export class FacultyController {
  constructor(private readonly facultyService: FacultyService) {}

  @Get()
  @ApiPaginatedResponse(FacultyModel)
  findAll(@Query() query: PaginationQueryDto) {
    return this.facultyService.findAll(query);
  }

  // ต้องประกาศก่อน ':id' ไม่งั้น 'with-departments' จะถูกจับเป็น id
  @Get('with-departments')
  @ApiServiceResponse(FacultyWithDepartmentsModel, { isArray: true })
  findAllWithDepartments() {
    return this.facultyService.findAllWithDepartments();
  }

  @Get(':id')
  @ApiServiceResponse(FacultyModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.facultyService.findOne(id);
  }

  @Post()
  @ApiServiceResponse(FacultyModel)
  create(@Body() dto: CreateFacultyDto, @CurrentUser() actor: AuthUser) {
    return this.facultyService.create(dto, actor);
  }

  @Put(':id')
  @ApiServiceResponse(FacultyModel)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFacultyDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.facultyService.update(id, dto, actor);
  }

  @Delete(':id')
  @ApiOkResponse({ description: 'Faculty deleted successfully' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.facultyService.remove(id, actor);
  }
}
