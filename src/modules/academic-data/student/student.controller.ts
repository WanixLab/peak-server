import {
  NotFoundException,
  BadRequestException,
  Body,
  Header,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { ApiPaginatedResponse } from '../../../common/dto/pagination.dto';
import { MENU_ACTION, MENU_PATH } from '../../../constants';
import { ApiServiceResponse, ServiceResponse } from '../../../response';
import { CurrentUser } from '../../authentication/auth/decorators/current-user.decorator';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { RequireMenuPermission } from '../../authentication/auth/decorators/require-menu-permission.decorator';
import { JwtAuthGuard } from '../../authentication/auth/guards/jwt-auth.guard';
import { MenuPermissionGuard } from '../../authentication/auth/guards/menu-permission.guard';
import { CreateStudentDto } from './dto/create-student.dto';
import { CreateStudentWithAccountDto } from './dto/create-student-with-account.dto';
import { ListStudentUsersDto } from './dto/list-student-users.dto';
import {
  ImportStudentRowDto,
  ImportStudentsDto,
} from './dto/import-students.dto';
import { ListStudentsDto } from './dto/list-students.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { StudentModel, StudentUserRefModel } from './entity/student.model';
import { StudentImportResultModel } from './entity/student-import.model';
import { ImportResultFileDto } from './dto/import-result-file.dto';
import { parseStudentImportFile } from './student-import-parser';
import { buildStudentImportResultFile } from './student-import-result-file';
import { StudentImportService } from './student-import.service';
import { StudentService } from './student.service';
import { AccessScopeService } from '../../authentication/access/access-scope.service';
import { Audit } from '../../activity-logs/audit-log/decorators/audit.decorator';
import { AUDIT_EVENT } from '../../../constants';

/** ไฟล์นำเข้าไม่เกิน 5 MB — ตรงกับที่เขียนไว้ในเทมเพลต */
const IMPORT_FILE_MAX_BYTES = 5 * 1024 * 1024;

/** ฟิลด์ที่ใช้จากไฟล์ที่ multer รับมา (โปรเจกต์ไม่ได้ติดตั้ง @types/multer) */
interface UploadedXlsx {
  originalname: string;
  buffer: Buffer;
}

@ApiTags('students')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('students')
export class StudentController {
  constructor(
    private readonly studentService: StudentService,
    private readonly studentImportService: StudentImportService,
    private readonly access: AccessScopeService,
  ) {}

  /** นักศึกษาต้องอยู่ในภาควิชาตามขอบเขตกลุ่มสิทธิ์ (นอกขอบเขต = 404) */
  private async assertStudentInScope(id: string, actor: AuthUser) {
    const scope = await this.access.academicScope(actor);
    if (!scope) return scope;
    const departmentId = await this.studentService.departmentOf(id);
    if (!departmentId || !scope.includes(departmentId)) {
      throw new NotFoundException('Student not found');
    }
    return scope;
  }

  @Get()
  @ApiPaginatedResponse(StudentModel)
  async findAll(
    @Query() query: ListStudentsDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.studentService.findAll(
      query,
      await this.access.academicScope(actor),
    );
  }

  // ต้องอยู่ก่อน :id ไม่งั้น "student-users" จะถูกจับเป็น id
  // บัญชีประเภท STUDENT ที่ยังไม่ผูกกับนักศึกษา — ใช้ใน dropdown ค้นหาบัญชีหน้าเพิ่มนักศึกษา
  @Get('student-users')
  @ApiServiceResponse(StudentUserRefModel, { isArray: true })
  findStudentUsers(@Query() query: ListStudentUsersDto) {
    return this.studentService.findStudentUsers(query);
  }

  @Get(':id')
  @ApiServiceResponse(StudentModel)
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.assertStudentInScope(id, actor);
    return this.studentService.findOne(id);
  }

  @Post()
  @Audit(AUDIT_EVENT.STUDENT_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.CREATE)
  @ApiServiceResponse(StudentModel)
  async create(@Body() dto: CreateStudentDto, @CurrentUser() actor: AuthUser) {
    this.access.assertDepartmentInScope(
      await this.access.academicScope(actor),
      dto.department_id,
    );
    return this.studentService.create(dto, actor);
  }

  @Post('with-account')
  @Audit(AUDIT_EVENT.STUDENT_CREATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.CREATE)
  @ApiServiceResponse(StudentModel)
  async createWithAccount(
    @Body() dto: CreateStudentWithAccountDto,
    @CurrentUser() actor: AuthUser,
  ) {
    this.access.assertDepartmentInScope(
      await this.access.academicScope(actor),
      dto.department_id,
    );
    return this.studentService.createWithAccount(dto, actor);
  }

  // เทมเพลตสร้างใหม่ทุกครั้งจากข้อมูลจริง (รหัสสาขาล่าสุด)
  @Get('import/template')
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOkResponse({ description: 'Student import template (.xlsx)' })
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @Header(
    'Content-Disposition',
    'attachment; filename="student-import-template.xlsx"',
  )
  async downloadTemplate() {
    return new StreamableFile(await this.studentImportService.template());
  }

  /**
   * อ่านไฟล์ .xlsx ที่อัปโหลด → แถวข้อมูล (ยังไม่ตรวจ/ไม่บันทึก)
   * ให้ server อ่านแทน browser เพราะไฟล์ที่ผ่าน Google Sheets/Numbers มักมีเซลล์แบบที่ตัวอ่านฝั่ง client ไม่รองรับ
   */
  @Post('import/parse')
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.CREATE)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiServiceResponse(ImportStudentRowDto, { isArray: true })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: IMPORT_FILE_MAX_BYTES } }),
  )
  async parseImport(@UploadedFile() file?: UploadedXlsx) {
    if (!file) throw new BadRequestException('กรุณาเลือกไฟล์ .xlsx');
    if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException('รองรับไฟล์ .xlsx เท่านั้น');
    }
    return ServiceResponse.ok(
      await parseStudentImportFile(file.buffer),
      'Student import file parsed',
    );
  }

  /**
   * ไฟล์ผลการนำเข้า (.xlsx) โทนสีเดียวกับเทมเพลต — หน้าบ้านส่งผลจาก POST /students/import กลับมา
   * ไม่บันทึกอะไร (รหัสผ่านชั่วคราวผ่านมาเพื่อจัดรูปแบบเท่านั้น)
   */
  @Post('import/result-file')
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.CREATE)
  @ApiProduces(
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @ApiOkResponse({ description: 'Student import result (.xlsx)' })
  @Header(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  )
  @Header(
    'Content-Disposition',
    'attachment; filename="student-import-result.xlsx"',
  )
  @Header('Cache-Control', 'no-store')
  async downloadImportResult(@Body() dto: ImportResultFileDto) {
    return new StreamableFile(
      await buildStudentImportResultFile(dto.rows, new Date()),
    );
  }

  // นำเข้าจากไฟล์ — ตรวจก่อน (validate) แล้วค่อยยืนยันบันทึก (import)
  @Post('import/validate')
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.CREATE)
  @ApiServiceResponse(StudentImportResultModel)
  validateImport(@Body() dto: ImportStudentsDto) {
    return this.studentImportService.validate(dto.rows);
  }

  @Post('import')
  @Audit(AUDIT_EVENT.STUDENT_IMPORTED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.CREATE)
  @ApiServiceResponse(StudentImportResultModel)
  async import(@Body() dto: ImportStudentsDto, @CurrentUser() actor: AuthUser) {
    return this.studentImportService.import(
      dto.rows,
      actor,
      await this.access.academicScope(actor),
    );
  }

  @Put(':id')
  @Audit(AUDIT_EVENT.STUDENT_UPDATED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.EDIT, {
    kind: 'student',
  })
  @ApiServiceResponse(StudentModel)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStudentDto,
    @CurrentUser() actor: AuthUser,
  ) {
    const scope = await this.assertStudentInScope(id, actor);
    if (dto.department_id) {
      this.access.assertDepartmentInScope(scope, dto.department_id);
    }
    return this.studentService.update(id, dto, actor);
  }

  @Delete(':id')
  @Audit(AUDIT_EVENT.STUDENT_DELETED, { mode: 'errors' })
  @RequireMenuPermission(MENU_PATH.STUDENT, MENU_ACTION.DELETE, {
    kind: 'student',
  })
  @ApiOkResponse({ description: 'Student deleted successfully' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ) {
    await this.assertStudentInScope(id, actor);
    return this.studentService.remove(id, actor);
  }
}
