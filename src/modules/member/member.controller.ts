import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ListMembersDto } from './dto/list-members.dto';
import { MemberModel } from './entity/member.model';
import { MemberService } from './member.service';

@ApiTags('member')
@Controller('member')
export class MemberController {
  constructor(private readonly memberService: MemberService) {}

  @Get()
  @ApiOkResponse({ type: MemberModel, isArray: true })
  findAll(@Query() query: ListMembersDto) {
    return this.memberService.findAll(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: MemberModel })
  findOne(@Param('id') id: string) {
    return this.memberService.findOne(id);
  }
}
