import {
  departmentWhere,
  type DepartmentScope,
} from '../../authentication/access/access-scope.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { resolveStatusCodes } from '../../../common/resolve-status-codes';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { CreateStudentDto } from './dto/create-student.dto';
import { CreateStudentWithAccountDto } from './dto/create-student-with-account.dto';
import { ListStudentUsersDto } from './dto/list-student-users.dto';
import { ListStudentsDto } from './dto/list-students.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import {
  PagedStudentModel,
  StudentModel,
  StudentUserRefModel,
} from './entity/student.model';
import { toStudentModel, toStudentModelFromFn } from './mapper/student.mapper';
import { deactivateStudentOfUser } from './student-cascade';
import {
  StudentFnRow,
  studentSelect,
  userRefSelect,
} from './select/student.select';
import { auditChanges } from '../../activity-logs/audit-log/utils/audit-diff.util';

/** สถานะเริ่มต้นของนักศึกษาที่เพิ่มใหม่ เมื่อไม่ได้ระบุ status_code */
const DEFAULT_STATUS_CODE = 'ACTIVE';
/** user_types.code ของบัญชีนักศึกษา */
const STUDENT_USER_TYPE_CODE = 'STUDENT';
/** จำนวนรายการสูงสุดที่ส่งกลับให้ dropdown ค้นหาบัญชี */
const STUDENT_USERS_LIMIT = 50;
const BCRYPT_SALT_ROUNDS = 10;

@Injectable()
export class StudentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** รายการนักศึกษาที่ active เท่านั้น เรียงล่าสุดขึ้นก่อน + แบ่งหน้า/ค้นหา/กรอง */
  /** ภาควิชาของนักศึกษา — ไว้เช็คขอบเขตกลุ่มสิทธิ์ */
  async departmentOf(id: string): Promise<string | null> {
    const row = await this.prisma.students.findUnique({
      where: { id },
      select: { department_id: true },
    });
    return row?.department_id ?? null;
  }

  async findAll(
    query: ListStudentsDto,
    scope: DepartmentScope = null,
  ): Promise<ServiceResponse<PagedStudentModel>> {
    // บัญชีที่ถูกลบในหน้าจัดการผู้ใช้ → ไม่แสดงในหน้านักศึกษา
    const where: Prisma.studentsWhereInput = {
      is_active: true,
      users: { is_active: true },
      ...departmentWhere(scope),
    };
    if (query.department_id) {
      where.AND = [{ department_id: query.department_id }];
    }
    if (query.admission_year) {
      where.admission_year = query.admission_year;
    }
    if (query.keyword) {
      where.OR = [
        { student_code: { contains: query.keyword, mode: 'insensitive' } },
        { name: { contains: query.keyword, mode: 'insensitive' } },
      ];
    }

    // ตัวเลขสรุปและตัวเลือกของตัวกรอง — นับจากนักศึกษาทุกคน ไม่ขึ้นกับตัวกรอง
    const base: Prisma.studentsWhereInput = {
      is_active: true,
      users: { is_active: true },
      ...departmentWhere(scope),
    };
    const inGroup: Prisma.studentsWhereInput = {
      users: {
        is_active: true,
        group_members: {
          some: {
            is_active: true,
            groups: { is_active: true },
            courses: { is_active: true },
          },
        },
      },
    };
    const [page, total, grouped, depts, years] = await Promise.all([
      this.findPage(query, where, scope !== null),
      this.prisma.students.count({ where: base }),
      this.prisma.students.count({ where: { AND: [base, inGroup] } }),
      this.prisma.students.findMany({
        where: base,
        distinct: ['department_id'],
        select: { departments: { select: { id: true, name: true } } },
      }),
      this.prisma.students.findMany({
        where: base,
        distinct: ['admission_year'],
        select: { admission_year: true },
        orderBy: { admission_year: 'desc' },
      }),
    ]);

    return ServiceResponse.ok(
      {
        ...page,
        summary: {
          total,
          departments: depts.length,
          grouped,
          ungrouped: total - grouped,
        },
        filter_options: {
          departments: depts
            .map((row) => row.departments)
            .sort((a, b) => a.name.localeCompare(b.name, 'th')),
          admission_years: years.map((row) => row.admission_year),
        },
      },
      'Students retrieved successfully',
    );
  }

  async findOne(id: string): Promise<ServiceResponse<StudentModel>> {
    return ServiceResponse.ok(
      await this.getModel(id),
      'Student retrieved successfully',
    );
  }

  /**
   * บัญชีประเภท STUDENT ที่ active และยังไม่ผูกกับนักศึกษาที่ active — ค้นหาได้ จำกัดจำนวนผลลัพธ์
   * ส่ง student_id มาด้วยตอนแก้ไข เพื่อรวมบัญชีของนักศึกษาคนนั้นไว้ในรายการ
   */
  async findStudentUsers(
    query: ListStudentUsersDto,
  ): Promise<ServiceResponse<StudentUserRefModel[]>> {
    const keyword = query.keyword?.trim();
    const rows = await this.prisma.user.findMany({
      where: {
        is_active: true,
        user_types: { code: STUDENT_USER_TYPE_CODE, is_active: true },
        OR: [
          { students: { isNot: { is_active: true } } },
          ...(query.student_id
            ? [{ students: { is: { id: query.student_id } } }]
            : []),
        ],
        ...(keyword
          ? {
              AND: [
                {
                  OR: [
                    { username: { contains: keyword, mode: 'insensitive' } },
                    { name: { contains: keyword, mode: 'insensitive' } },
                    { email: { contains: keyword, mode: 'insensitive' } },
                  ],
                },
              ],
            }
          : {}),
      },
      select: userRefSelect,
      orderBy: { username: 'asc' },
      take: STUDENT_USERS_LIMIT,
    });

    return ServiceResponse.ok(rows, 'Student users retrieved successfully');
  }

  async create(
    input: CreateStudentDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<StudentModel>> {
    const dto = await resolveStatusCodes(this.prisma, {
      ...this.normalize(input),
      status_code: input.status_code ?? DEFAULT_STATUS_CODE,
    });
    await this.ensureDepartmentExists(dto.department_id);
    await this.ensureStudentUser(dto.user_id);
    await this.ensureUnique(dto.user_id, dto.student_code);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.STUDENT_CREATED,
        description: `student_code=${dto.student_code} name=${dto.name}`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.students.create({
          data: {
            user_id: dto.user_id,
            department_id: dto.department_id,
            status_id: dto.status_id,
            student_code: dto.student_code,
            name: dto.name,
            admission_year: dto.admission_year,
            is_active: dto.is_active ?? true,
            created_by: actor.username,
            created_at: nowLocal(),
          },
          select: { id: true },
        }),
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getModel(created.id),
      'Student created successfully',
    );
  }

  /** สร้างบัญชีผู้ใช้ประเภท STUDENT พร้อมนักศึกษาใน transaction เดียว */
  async createWithAccount(
    input: CreateStudentWithAccountDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<StudentModel>> {
    const {
      username,
      email,
      password,
      user_name,
      user_status_code,
      profile_url,
      ...student
    } = input;
    const dto = await resolveStatusCodes(this.prisma, {
      ...this.normalize(student),
      status_code: student.status_code ?? DEFAULT_STATUS_CODE,
    });
    const account = {
      username: username.trim(),
      email: email.trim().toLowerCase(),
    };
    await this.ensureDepartmentExists(dto.department_id);
    await this.ensureUnique(undefined, dto.student_code);
    await this.ensureAccountUnique(account.username, account.email);
    const userTypeId = await this.getStudentUserTypeId();
    const { status_id: userStatusId } = await resolveStatusCodes(this.prisma, {
      status_code: user_status_code ?? DEFAULT_STATUS_CODE,
    });
    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

    const created = await this.auditLog.track(
      {
        ...AUDIT_EVENT.STUDENT_CREATED,
        description: `student_code=${dto.student_code} name=${dto.name} username=${account.username} (new account)`,
        actor: this.actorOf(actor),
      },
      () =>
        this.prisma.$transaction(async (tx) => {
          const user = await tx.user.create({
            data: {
              username: account.username,
              name: user_name?.trim() || dto.name,
              email: account.email,
              password: passwordHash,
              status_id: userStatusId,
              user_type_id: userTypeId,
              profile_url: profile_url?.trim() || null,
              // บัญชีที่สร้างให้นักศึกษาต้องเปลี่ยนรหัสผ่านตอนเข้าสู่ระบบครั้งแรกเสมอ
              must_change_password: true,
              created_by: actor.username,
              created_at: nowLocal(),
            },
            select: { id: true },
          });
          return tx.students.create({
            data: {
              user_id: user.id,
              department_id: dto.department_id,
              status_id: dto.status_id,
              student_code: dto.student_code,
              name: dto.name,
              admission_year: dto.admission_year,
              is_active: dto.is_active ?? true,
              created_by: actor.username,
              created_at: nowLocal(),
            },
            select: { id: true },
          });
        }),
      (result) => result.id,
    );

    return ServiceResponse.created(
      await this.getModel(created.id),
      'Student created successfully',
    );
  }

  async update(
    id: string,
    input: UpdateStudentDto,
    actor: AuthUser,
  ): Promise<ServiceResponse<StudentModel>> {
    const dto = await resolveStatusCodes(this.prisma, this.normalize(input));
    if (dto.department_id) {
      await this.ensureDepartmentExists(dto.department_id);
    }
    const current = await this.prisma.students.findUnique({
      where: { id },
      select: { user_id: true, student_code: true, is_active: true },
    });
    if (!current) {
      throw new NotFoundException('Student not found');
    }
    // เช็กประเภทบัญชีเฉพาะตอนเปลี่ยนบัญชี — นักศึกษาเดิมที่ผูกบัญชีประเภทอื่นไว้ยังแก้ข้อมูลอื่นได้
    if (dto.user_id && dto.user_id !== current.user_id) {
      await this.ensureStudentUser(dto.user_id);
    }
    // เปิดใช้งานคืน ต้องเช็กบัญชี/รหัสเดิมกับนักศึกษาที่ active อยู่ด้วย
    const reactivating = dto.is_active === true && !current.is_active;
    await this.ensureUnique(
      dto.user_id ?? (reactivating ? current.user_id : undefined),
      dto.student_code ?? (reactivating ? current.student_code : undefined),
      id,
    );

    const before = await this.prisma.students.findUnique({ where: { id } });
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.STUDENT_UPDATED,
        entityId: id,
        actor: this.actorOf(actor),
        changes: auditChanges(before, dto),
      },
      () =>
        this.prisma.students.update({
          where: { id },
          data: {
            ...dto,
            updated_at: nowLocal(),
            updated_by: actor.username,
          },
          select: { id: true },
        }),
    );

    return ServiceResponse.ok(
      await this.getModel(id),
      'Student updated successfully',
    );
  }

  /** ลบ (soft delete) นักศึกษา — บัญชีผู้ใช้ยังอยู่ และกลับมาเลือกผูกใหม่ได้ */
  async remove(id: string, actor: AuthUser): Promise<ServiceResponse<null>> {
    await this.auditLog.track(
      {
        ...AUDIT_EVENT.STUDENT_DELETED,
        entityId: id,
        actor: this.actorOf(actor),
      },
      async () => {
        const student = await this.prisma.students.findUnique({
          where: { id },
          select: { user_id: true },
        });
        if (!student) {
          throw new NotFoundException('Student not found');
        }
        // เอาออกจากทุกกลุ่มด้วย เพื่อให้หน้ากลุ่ม/ทีมตรงกับหน้านักศึกษา
        return this.prisma.$transaction(async (tx) => {
          const audit = { updated_at: nowLocal(), updated_by: actor.username };
          await deactivateStudentOfUser(tx, student.user_id, audit);
          return tx.students.update({
            where: { id },
            data: { is_active: false, ...audit },
            select: { id: true },
          });
        });
      },
    );

    return ServiceResponse.empty('Student deleted successfully');
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private actorOf(actor: AuthUser) {
    return {
      id: actor.userId,
      name: actor.username,
      type: AUDIT_ACTOR_TYPE.USER,
    };
  }

  /** ตัดช่องว่างหัวท้าย เพื่อให้เช็กรหัสซ้ำได้ตรงกัน */
  private normalize<T extends UpdateStudentDto>(dto: T): T {
    return {
      ...dto,
      ...(dto.student_code !== undefined
        ? { student_code: dto.student_code.trim() }
        : {}),
      ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
    };
  }

  /**
   * หน้าของรายการนักศึกษา — ใช้ get_student_list() ใน DB
   * function นั้นเรียงได้แบบเดียว (ล่าสุดขึ้นก่อน) จึงใช้ Prisma เมื่อกดเรียงตามหัวคอลัมน์
   */
  private async findPage(
    query: ListStudentsDto,
    where: Prisma.studentsWhereInput,
    scoped = false,
  ): Promise<{ items: StudentModel[]; total_count: number }> {
    // get_student_list() ไม่รู้จักขอบเขตกลุ่มสิทธิ์ — มีขอบเขตต้องใช้ where ของ Prisma
    if (query.sort_field || scoped) {
      if (!query.sort_field) {
        query = { ...query, sort_field: 'name', sort_dir: 'asc' };
      }
      const [rows, total_count] = await Promise.all([
        this.prisma.students.findMany({
          where,
          select: studentSelect,
          orderBy: studentOrderBy(query),
          skip: query.page * query.page_size,
          take: query.page_size,
        }),
        this.prisma.students.count({ where }),
      ]);
      return { items: rows.map(toStudentModel), total_count };
    }

    const filters = Prisma.sql`
      filter_department_id  => ${query.department_id ?? null}::uuid,
      filter_admission_year => ${query.admission_year ?? null}::int,
      search_keyword        => ${query.keyword ?? null}::text`;
    const rows = await this.prisma.$queryRaw<StudentFnRow[]>`
      SELECT * FROM get_student_list(
        ${filters},
        page_index => ${query.page}::int,
        page_size  => ${query.page_size}::int
      )`;
    let total_count = Number(rows[0]?.total_count ?? 0);
    if (!rows.length && query.page > 0) {
      // เลยหน้าสุดท้าย: ยังต้องตอบจำนวนจริงกลับไป
      const [first] = await this.prisma.$queryRaw<{ total_count: bigint }[]>`
        SELECT total_count FROM get_student_list(${filters}, page_size => 1)`;
      total_count = Number(first?.total_count ?? 0);
    }
    return { items: rows.map(toStudentModelFromFn), total_count };
  }

  /** นักศึกษารายคน — ใช้ get_student_detail() ใน DB */
  private async getModel(id: string): Promise<StudentModel> {
    const [row] = await this.prisma.$queryRaw<StudentFnRow[]>`
      SELECT * FROM get_student_detail(${id}::uuid)`;
    if (!row) {
      throw new NotFoundException('Student not found');
    }
    return toStudentModelFromFn(row);
  }

  private async ensureExists(id: string): Promise<void> {
    const row = await this.prisma.students.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Student not found');
    }
  }

  private async ensureDepartmentExists(departmentId: string): Promise<void> {
    const row = await this.prisma.departments.findFirst({
      where: { id: departmentId, is_active: true },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Department not found');
    }
  }

  /** บัญชีต้อง active และเป็นประเภท STUDENT */
  private async ensureStudentUser(userId: string): Promise<void> {
    const row = await this.prisma.user.findFirst({
      where: { id: userId, is_active: true },
      select: { user_types: { select: { code: true } } },
    });
    if (!row) {
      throw new NotFoundException('User not found');
    }
    if (row.user_types.code !== STUDENT_USER_TYPE_CODE) {
      throw new BadRequestException('User is not a student account');
    }
  }

  private async getStudentUserTypeId(): Promise<string> {
    const row = await this.prisma.user_types.findFirst({
      where: { code: STUDENT_USER_TYPE_CODE, is_active: true },
      select: { id: true },
    });
    if (!row) {
      throw new NotFoundException('Student user type not found');
    }
    return row.id;
  }

  /** username และอีเมลของบัญชีใหม่ ห้ามซ้ำกับบัญชีที่ active */
  private async ensureAccountUnique(
    username: string,
    email: string,
  ): Promise<void> {
    const byUsername = await this.prisma.user.findFirst({
      where: { username, is_active: true },
      select: { id: true },
    });
    if (byUsername) throw new ConflictException('Username already exists');

    const byEmail = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' }, is_active: true },
      select: { id: true },
    });
    if (byEmail) throw new ConflictException('Email already exists');
  }

  /** บัญชีผู้ใช้และรหัสนักศึกษา ห้ามซ้ำกับนักศึกษาที่ active (ยกเว้นตัวเอง ตอนแก้ไข) */
  private async ensureUnique(
    userId?: string,
    studentCode?: string,
    excludeId?: string,
  ): Promise<void> {
    const notSelf = excludeId ? { id: { not: excludeId } } : {};
    if (userId) {
      const existing = await this.prisma.students.findFirst({
        where: { user_id: userId, is_active: true, ...notSelf },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException('User is already linked to a student');
      }
    }

    if (studentCode) {
      const existing = await this.prisma.students.findFirst({
        where: { student_code: studentCode, is_active: true, ...notSelf },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Student code already exists');
    }
  }
}

/** ลำดับตามหัวคอลัมน์ที่กด — ไม่ระบุ = ชื่อ ก–ฮ */
function studentOrderBy(
  query: ListStudentsDto,
): Prisma.studentsOrderByWithRelationInput[] {
  const dir = query.sort_dir;
  switch (query.sort_field) {
    case 'student_code':
      return [{ student_code: dir }];
    case 'department':
      return [{ departments: { name: dir } }, { name: 'asc' }];
    case 'admission_year':
      return [{ admission_year: dir }, { name: 'asc' }];
    case 'groups':
      return [{ users: { group_members: { _count: dir } } }, { name: 'asc' }];
    case 'name':
      return [{ name: dir }];
    default:
      return [{ name: 'asc' }];
  }
}
