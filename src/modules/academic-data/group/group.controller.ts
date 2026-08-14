import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ApiPaginatedResponse,
  PaginationQueryDto,
} from '../../../common/dto/pagination.dto';
import { ApiServiceResponse } from '../../../response';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { ListGroupMembersDto } from './dto/list-group-members.dto';
import { GroupMemberModel, GroupModel } from './entity/group.model';
import { GroupService } from './group.service';

@ApiTags('groups')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('groups')
export class GroupController {
  constructor(private readonly groupService: GroupService) {}

  @Get()
  @ApiPaginatedResponse(GroupModel)
  findAll(@Query() query: PaginationQueryDto) {
    return this.groupService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(GroupModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.groupService.findOne(id);
  }

  // สมาชิกกลุ่มเป็นความสัมพันธ์ many-to-many กับรายวิชา จึงอยู่เป็น endpoint ย่อย
  // ใต้ path เดิม ไม่แยกเป็นโมดูลใหม่
  @Get(':id/members')
  @ApiPaginatedResponse(GroupMemberModel)
  findMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListGroupMembersDto,
  ) {
    return this.groupService.findMembers(id, query);
  }
}
