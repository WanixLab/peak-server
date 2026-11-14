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
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { DepartmentService } from './department.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { DepartmentModel } from './entity/department.model';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';
import { AccessScopeService } from '../../authentication/access/access-scope.service';

@ApiTags('departments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('departments')
export class DepartmentController {
  constructor(
    private readonly departmentService: DepartmentService,
    private readonly access: AccessScopeService,
  ) {}

  @Get()
  @ApiPaginatedResponse(DepartmentModel)
  findAll(@Query() query: PaginationQueryDto) {
    return this.departmentService.findAll(query);
  }

  @Get(':id')
  @ApiServiceResponse(DepartmentModel)
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.departmentService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.DEPARTMENT_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.CREATE)
  @ApiServiceResponse(DepartmentModel)
  async create(
    @Body() dto: CreateDepartmentDto,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.access.assertFullAcademicScope(actor);
    return this.departmentService.create(dto, actor);
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.DEPARTMENT_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.EDIT, {
    kind: 'department',
  })
  @ApiServiceResponse(DepartmentModel)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentUser() actor: AuthUser,
  ) {
    this.access.assertDepartmentInScope(
      await this.access.academicScope(actor),
      id,
    );
    return this.departmentService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.DEPARTMENT_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.DELETE, {
    kind: 'department',
  })
  @ApiOkResponse({ description: 'Department deleted successfully' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    this.access.assertDepartmentInScope(
      await this.access.academicScope(actor),
      id,
    );
    return this.departmentService.remove(id, actor);
  }
}
