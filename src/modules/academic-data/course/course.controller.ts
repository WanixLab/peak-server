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
import { CourseService } from './course.service';
import { ListCoursesDto } from './dto/list-courses.dto';
import { CourseSummaryModel } from './entity/course-summary.model';
import { CourseModel } from './entity/course.model';

@ApiTags('courses')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('courses')
export class CourseController {
  constructor(private readonly courseService: CourseService) {}

  @Get()
  @ApiPaginatedResponse(CourseModel)
  findAll(@Query() query: ListCoursesDto) {
    return this.courseService.findAll(query);
  }

  // ต้องประกาศก่อน ':id' ไม่งั้น 'summary' จะถูกจับเป็น id
  @Get('summary')
  @ApiServiceResponse(CourseSummaryModel)
  summary() {
    return this.courseService.summary();
  }

  @Get(':id')
  @ApiServiceResponse(CourseModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.courseService.findOne(id);
  }
}
