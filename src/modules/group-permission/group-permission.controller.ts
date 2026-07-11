import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { GroupPermissionService } from './group-permission.service';

@ApiTags('group-permission')
@Controller('group-permission')
export class GroupPermissionController {
  constructor(
    private readonly groupPermissionService: GroupPermissionService,
  ) {}

  @Get('health')
  health(): string {
    return this.groupPermissionService.ping();
  }
}
