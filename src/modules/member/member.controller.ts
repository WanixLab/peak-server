import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiServiceResponse } from '../../response';
import { ListMembersDto } from './dto/list-members.dto';
import { MemberModel } from './entity/member.model';
import { MemberService } from './member.service';

@ApiTags('member')
@Controller('member')
export class MemberController {
  constructor(private readonly memberService: MemberService) {}

  @Get()
  @ApiServiceResponse(MemberModel, { isArray: true })
  findAll(@Query() query: ListMembersDto) {
    // service คืน ServiceResponse มาแล้ว — interceptor ปล่อยผ่านไม่ห่อซ้ำ
    return this.memberService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(MemberModel)
  findOne(@Param('id') id: string) {
    return this.memberService.findOne(id);
  }
}
