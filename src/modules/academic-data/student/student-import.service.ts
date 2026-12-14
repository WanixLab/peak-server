import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { resolveStatusCodes } from '../../../common/resolve-status-codes';
import { nowLocal } from '../../../common/time.util';
import { AUDIT_ACTOR_TYPE, AUDIT_EVENT } from '../../../constants';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import { AuditLogService } from '../../activity-logs/audit-log/audit-log.service';
import { admissionYearError } from './admission-year';
import { ImportStudentRowDto } from './dto/import-students.dto';
import type { StudentImportTemplateData } from './student-import-template';
import {
  StudentImportErrorModel,
  StudentImportResultModel,
  StudentImportRowResultModel,
} from './entity/student-import.model';

const STUDENT_USER_TYPE_CODE = 'STUDENT';
const DEFAULT_STATUS_CODE = 'ACTIVE';
/**
 * ผู้ที่นำเข้าเป็นนักศึกษาทั้งหมด จึงเป็นได้แค่หัวหน้ากลุ่มหรือสมาชิก
 * (ที่ปรึกษากลุ่มเป็นบทบาทของอาจารย์ — กำหนดในหน้ากลุ่ม/ทีม)
 */
type TeamRoleCode = 'LEADER' | 'MEMBER';
/** ป้ายบทบาทในไฟล์ → user_types.code (รับทั้งป้ายไทยใน dropdown และรหัส) */
const TEAM_ROLE_LABELS: Record<string, TeamRoleCode> = {
  สมาชิก: 'MEMBER',
  หัวหน้ากลุ่ม: 'LEADER',
  หัวหน้าทีม: 'LEADER',
  member: 'MEMBER',
  leader: 'LEADER',
};
const BCRYPT_SALT_ROUNDS = 10;
/** hash รหัสผ่านทีละกี่แถวพร้อมกัน — bcrypt ใช้ thread pool ของ Node */
const HASH_CONCURRENCY = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** ช่องจำเป็นใน sheet “กรอกข้อมูล” — ใช้บอกว่าช่องไหนยังว่าง */
const REQUIRED_FIELDS = [
  { field: 'student_code', label: 'รหัสนักศึกษา', column: 'A' },
  { field: 'name', label: 'ชื่อ-นามสกุล', column: 'B' },
  { field: 'email', label: 'อีเมล', column: 'C' },
  { field: 'username', label: 'ชื่อผู้ใช้', column: 'D' },
  { field: 'department_code', label: 'รหัสสาขา', column: 'E' },
  { field: 'admission_year', label: 'ปีที่เข้าศึกษา', column: 'F' },
] as const;
/** ช่องทีม (G–J) — ไม่บังคับ แต่ถ้าเริ่มกรอกต้องครบทั้ง 4 ช่อง */
const TEAM_FIELDS = [
  { field: 'course_code', label: 'รหัสวิชา', column: 'G' },
  { field: 'team_name', label: 'ทีม', column: 'H' },
  { field: 'team_role', label: 'บทบาทในทีม', column: 'I' },
  { field: 'team_position', label: 'ตำแหน่งในทีม', column: 'J' },
] as const;
/** รหัสนักศึกษา = ตัวเลข 8 หลัก เช่น 69000011 */
const STUDENT_CODE_PATTERN = /^\d{8}$/;
const PASSWORD_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** แถวที่ตรวจแล้ว — ถ้าไม่มี error จะมีค่าที่พร้อมบันทึก */
interface CheckedRow {
  result: StudentImportRowResultModel;
  ready?: {
    student_code: string;
    name: string;
    email: string;
    username: string;
    department_id: string;
    admission_year: number;
    teams: ReadyTeam[];
  };
}

interface ReadyTeam {
  course_id: string;
  course_code: string;
  name: string;
  /** ทีมเดิมในวิชา — ไม่มี = สร้างใหม่ */
  group_id?: string;
  role_code: TeamRoleCode;
  position: string | null;
}

const teamKey = (courseId: string, name: string) =>
  `${courseId}|${name.toLowerCase()}`;
const splitPipe = (value: string) =>
  value
    .split('|')
    .map((item) => item.trim())
    .filter(Boolean);

const lower = (value: string) => value.toLowerCase();

/**
 * นำเข้านักศึกษาจากไฟล์ (หน้าบ้านอ่าน sheet “กรอกข้อมูล” แล้วส่งเป็นแถว)
 * ทุกแถวสร้างบัญชีประเภท STUDENT ใหม่ + นักศึกษาที่ผูกสาขาตามรหัสสาขา
 */
@Injectable()
export class StudentImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * ไฟล์เทมเพลต .xlsx — รายการสาขา รายวิชา และทีมใน sheet “รหัสอ้างอิง”
   * สร้างจากข้อมูลที่ active ในระบบ ณ ตอนดาวน์โหลด
   */
  async templateData(): Promise<StudentImportTemplateData> {
    const [departments, courses, memberships] = await Promise.all([
      this.prisma.departments.findMany({
        where: { is_active: true, faculties: { is_active: true } },
        select: {
          code: true,
          name: true,
          faculties: { select: { name: true } },
        },
        orderBy: [{ faculties: { name: 'asc' } }, { code: 'asc' }],
      }),
      this.prisma.courses.findMany({
        where: { is_active: true },
        select: {
          id: true,
          course_code: true,
          name: true,
          departments: { select: { code: true } },
        },
        orderBy: { course_code: 'asc' },
      }),
      // ทีมเดิม = กลุ่มที่มีสมาชิก active ในวิชานั้น (กติกาเดียวกับหน้ากลุ่ม/ทีม)
      this.prisma.group_members.groupBy({
        by: ['group_id', 'course_id'],
        where: { is_active: true, groups: { is_active: true } },
        _count: { _all: true },
      }),
    ]);
    const courseCode = new Map(courses.map((c) => [c.id, c.course_code]));
    const teamRows = memberships.filter((row) => courseCode.has(row.course_id));
    const groups = await this.prisma.groups.findMany({
      where: { id: { in: teamRows.map((row) => row.group_id) } },
      select: { id: true, name: true },
    });
    const groupName = new Map(groups.map((group) => [group.id, group.name]));

    return {
      departments: departments.map((department) => ({
        code: department.code,
        name: department.name,
        faculty: department.faculties.name,
      })),
      courses: courses.map((course) => ({
        code: course.course_code,
        name: course.name,
        department_code: course.departments.code,
      })),
      teams: teamRows
        .map((row) => ({
          name: groupName.get(row.group_id) ?? '',
          course_code: courseCode.get(row.course_id) ?? '',
          members: row._count._all,
        }))
        .filter((team) => team.name)
        .sort(
          (a, b) =>
            a.course_code.localeCompare(b.course_code) ||
            a.name.localeCompare(b.name, 'th'),
        ),
      year: new Date().getFullYear(),
    };
  }

  /** ตรวจอย่างเดียว ไม่บันทึก */
  async validate(
    rows: ImportStudentRowDto[],
  ): Promise<ServiceResponse<StudentImportResultModel>> {
    const checked = await this.check(rows);
    return ServiceResponse.ok(
      this.summarize(checked.map((row) => row.result)),
      'Student import validated',
    );
  }

  /** ตรวจซ้ำแล้วบันทึกเฉพาะแถวที่ผ่าน — แต่ละแถวเป็น transaction ของตัวเอง แถวหนึ่งพังไม่กระทบแถวอื่น */
  async import(
    rows: ImportStudentRowDto[],
    actor: AuthUser,
    scope: string[] | null = null,
  ): Promise<ServiceResponse<StudentImportResultModel>> {
    const checked = await this.check(rows);
    // ขอบเขตกลุ่มสิทธิ์ — นำเข้าได้เฉพาะสาขาที่ดูแล
    if (
      scope &&
      checked.some(
        (row) => row.ready && !scope.includes(row.ready.department_id),
      )
    ) {
      throw new ForbiddenException('มีแถวที่สาขาอยู่นอกขอบเขตสิทธิ์ของคุณ');
    }
    const userTypeId = await this.getStudentUserTypeId();
    const { status_id: statusId } = await resolveStatusCodes(this.prisma, {
      status_code: DEFAULT_STATUS_CODE,
    });
    const roles = await this.prisma.user_types.findMany({
      where: {
        code: { in: ['LEADER', 'MEMBER'] },
        kind: 'GROUP_ROLE',
        is_active: true,
      },
      select: { id: true, code: true },
    });
    const roleIds = new Map(roles.map((role) => [role.code, role.id]));
    // ทีมที่สร้างใหม่ระหว่างนำเข้า — แถวถัดไปที่ชื่อทีมเดียวกันในวิชาเดียวกันจะเข้าทีมนี้แทนการสร้างซ้ำ
    const createdTeams = new Map<string, string>();

    const results = await this.auditLog.track(
      {
        ...AUDIT_EVENT.STUDENT_IMPORTED,
        description: `rows=${rows.length}`,
        actor: {
          id: actor.userId,
          name: actor.username,
          type: AUDIT_ACTOR_TYPE.USER,
        },
      },
      async () => {
        const out: StudentImportRowResultModel[] = [];
        for (let i = 0; i < checked.length; i += HASH_CONCURRENCY) {
          const chunk = checked.slice(i, i + HASH_CONCURRENCY);
          // hash พร้อมกันทั้ง chunk แต่บันทึกทีละแถว เพื่อให้เช็กซ้ำใน DB ได้ตามลำดับ
          const prepared = await Promise.all(
            chunk.map(async (row) => {
              if (!row.ready) return { row };
              const password = this.temporaryPassword();
              const hash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
              return { row, password, hash };
            }),
          );
          for (const { row, password, hash } of prepared) {
            if (!row.ready || !password || !hash) {
              out.push(row.result);
              continue;
            }
            out.push(
              await this.createRow(row, password, hash, {
                userTypeId,
                statusId,
                roleIds,
                createdTeams,
                actor,
              }),
            );
          }
        }
        return out;
      },
      undefined,
      (rows) => {
        const created = rows.filter((row) => row.status === 'created');
        return [
          { field: 'created_count', newValue: `${created.length} คน` },
          {
            field: 'failed_count',
            newValue: `${rows.length - created.length} คน`,
          },
          {
            field: 'students',
            newValue:
              created
                .map((row) => `${row.student_code} ${row.name}`)
                .join('\n') || null,
          },
        ];
      },
    );

    return ServiceResponse.ok(
      this.summarize(results),
      'Students imported successfully',
    );
  }

  // ==========================================================================
  // helpers
  // ==========================================================================

  private async createRow(
    row: CheckedRow,
    password: string,
    hash: string,
    ctx: {
      userTypeId: string;
      statusId: string;
      roleIds: Map<string, string>;
      createdTeams: Map<string, string>;
      actor: AuthUser;
    },
  ): Promise<StudentImportRowResultModel> {
    const data = row.ready!;
    try {
      const { student, groupIds } = await this.prisma.$transaction(
        async (tx) => {
          const now = nowLocal();
          const user = await tx.user.create({
            data: {
              username: data.username,
              name: data.name,
              email: data.email,
              password: hash,
              status_id: ctx.statusId,
              user_type_id: ctx.userTypeId,
              must_change_password: true,
              created_by: ctx.actor.username,
              created_at: now,
            },
            select: { id: true },
          });
          const student = await tx.students.create({
            data: {
              user_id: user.id,
              department_id: data.department_id,
              status_id: ctx.statusId,
              student_code: data.student_code,
              name: data.name,
              admission_year: data.admission_year,
              created_by: ctx.actor.username,
              created_at: now,
            },
            select: { id: true },
          });

          const groupIds: string[] = [];
          for (const team of data.teams) {
            const roleId = ctx.roleIds.get(team.role_code);
            if (!roleId) throw new Error(`Unknown role ${team.role_code}`);
            const groupId =
              team.group_id ??
              ctx.createdTeams.get(teamKey(team.course_id, team.name)) ??
              (
                await tx.groups.create({
                  data: {
                    name: team.name,
                    created_by: ctx.actor.username,
                    created_at: now,
                  },
                  select: { id: true },
                })
              ).id;
            await tx.group_members.create({
              data: {
                group_id: groupId,
                course_id: team.course_id,
                user_id: user.id,
                role_id: roleId,
                position: team.position,
                created_by: ctx.actor.username,
                created_at: now,
              },
            });
            groupIds.push(groupId);
          }
          return { student, groupIds };
        },
      );
      // จำทีมใหม่หลัง commit แล้วเท่านั้น — ถ้าแถวนี้ rollback ทีมก็ไม่ถูกสร้าง
      data.teams.forEach((team, index) => {
        if (!team.group_id) {
          ctx.createdTeams.set(
            teamKey(team.course_id, team.name),
            groupIds[index],
          );
        }
      });
      return {
        ...row.result,
        teams: row.result.teams.map((team, index) => ({
          ...team,
          group_id: groupIds[index],
        })),
        status: 'created',
        student_id: student.id,
        username: data.username,
        temporary_password: password,
      };
    } catch (error) {
      // ส่วนใหญ่คือชนกับข้อมูลที่ถูกเพิ่มระหว่างตรวจกับบันทึก (unique index)
      return {
        ...row.result,
        status: 'failed',
        errors: [
          {
            code: 'SAVE_FAILED',
            message: `บันทึกไม่สำเร็จ: ${error instanceof Error ? error.message.split('\n').pop() : String(error)}`,
          },
        ],
      };
    }
  }

  /** ตรวจทุกแถว: ช่องจำเป็น รูปแบบ ซ้ำในไฟล์ ซ้ำในระบบ และรหัสสาขาต้องมีในระบบ */
  private async check(rows: ImportStudentRowDto[]): Promise<CheckedRow[]> {
    const clean = rows.map((row) => ({
      row_number: row.row_number,
      student_code: row.student_code?.trim() ?? '',
      name: row.name?.trim() ?? '',
      email: lower(row.email?.trim() ?? ''),
      username: row.username?.trim() ?? '',
      department_code: row.department_code?.trim() ?? '',
      admission_year: row.admission_year?.trim() ?? '',
      course_code: row.course_code?.trim() ?? '',
      team_name: row.team_name?.trim() ?? '',
      team_role: row.team_role?.trim() ?? '',
      team_position: row.team_position?.trim() ?? '',
    }));
    const courseCodes = [
      ...new Set(clean.flatMap((row) => splitPipe(row.course_code))),
    ];

    const codes = clean.map((row) => row.student_code).filter(Boolean);
    const usernames = clean.map((row) => row.username).filter(Boolean);
    const emails = clean.map((row) => row.email).filter(Boolean);
    const [students, users, departments, courses] = await Promise.all([
      this.prisma.students.findMany({
        where: { is_active: true, student_code: { in: codes } },
        select: { student_code: true },
      }),
      this.prisma.user.findMany({
        where: {
          is_active: true,
          OR: [
            { username: { in: usernames, mode: 'insensitive' } },
            { email: { in: emails, mode: 'insensitive' } },
          ],
        },
        select: { username: true, email: true },
      }),
      this.prisma.departments.findMany({
        where: { is_active: true },
        select: { id: true, code: true },
      }),
      this.prisma.courses.findMany({
        where: {
          is_active: true,
          course_code: { in: courseCodes, mode: 'insensitive' },
        },
        select: {
          id: true,
          course_code: true,
          assessment_type: true,
          department_id: true,
          departments: { select: { code: true } },
        },
      }),
    ]);
    // ทีมเดิมของวิชาที่อ้างถึง — กติกาเดียวกับหน้ากลุ่ม/ทีม (กลุ่มที่มีสมาชิก active ในวิชานั้น)
    const memberships = await this.prisma.group_members.findMany({
      where: {
        is_active: true,
        course_id: { in: courses.map((course) => course.id) },
        groups: { is_active: true },
      },
      select: { course_id: true, groups: { select: { id: true, name: true } } },
      distinct: ['group_id', 'course_id'],
    });
    const existingTeams = new Map<string, Set<string>>();
    for (const member of memberships) {
      const key = teamKey(member.course_id, member.groups.name);
      existingTeams.set(
        key,
        (existingTeams.get(key) ?? new Set()).add(member.groups.id),
      );
    }
    const takenCodes = new Set(students.map((row) => row.student_code));
    const takenUsernames = new Set(users.map((row) => lower(row.username)));
    const takenEmails = new Set(users.map((row) => lower(row.email)));
    const count = (values: string[]) =>
      values.reduce(
        (map, value) => map.set(value, (map.get(value) ?? 0) + 1),
        new Map<string, number>(),
      );
    const codeCount = count(codes);
    const usernameCount = count(usernames.map(lower));
    const emailCount = count(emails);

    return clean.map((row) => {
      const errors: StudentImportErrorModel[] = [];
      const fail = (code: string, message: string) =>
        errors.push({ code, message });

      // บอกทีละช่องว่าว่างตรงไหน พร้อมตำแหน่งเซลล์ในชีต (คอลัมน์ A–F ตามเทมเพลต)
      const missing = REQUIRED_FIELDS.filter(({ field }) => !row[field]).map(
        ({ label, column }) => `${label} (${column}${row.row_number})`,
      );
      if (missing.length) {
        fail('REQUIRED', `ยังไม่ได้กรอก: ${missing.join(', ')}`);
      }
      if (row.email && !EMAIL_PATTERN.test(row.email)) {
        fail('EMAIL_INVALID', 'อีเมลไม่ถูกต้อง');
      }
      const year = Number(row.admission_year);
      if (row.admission_year) {
        const yearError = /^\d{4}$/.test(row.admission_year)
          ? admissionYearError(year)
          : 'ปีที่เข้าศึกษาต้องเป็น ค.ศ. 4 หลัก';
        if (yearError) fail('YEAR_INVALID', yearError);
      }

      if (row.student_code) {
        if (!STUDENT_CODE_PATTERN.test(row.student_code)) {
          fail(
            'STUDENT_CODE_INVALID',
            `รหัสนักศึกษาต้องเป็นตัวเลข 8 หลัก (ได้ “${row.student_code}” ${row.student_code.length} ตัว)`,
          );
        }
        if ((codeCount.get(row.student_code) ?? 0) > 1) {
          fail('STUDENT_CODE_DUPLICATE_IN_FILE', 'รหัสนักศึกษาซ้ำในไฟล์');
        }
        if (takenCodes.has(row.student_code)) {
          fail('STUDENT_CODE_EXISTS', 'รหัสนักศึกษานี้มีในระบบแล้ว');
        }
      }
      if (row.username) {
        if ((usernameCount.get(lower(row.username)) ?? 0) > 1) {
          fail('USERNAME_DUPLICATE_IN_FILE', 'ชื่อผู้ใช้ซ้ำในไฟล์');
        }
        if (takenUsernames.has(lower(row.username))) {
          fail('USERNAME_EXISTS', 'ชื่อผู้ใช้นี้มีในระบบแล้ว');
        }
      }
      if (row.email) {
        if ((emailCount.get(row.email) ?? 0) > 1) {
          fail('EMAIL_DUPLICATE_IN_FILE', 'อีเมลซ้ำในไฟล์');
        }
        if (takenEmails.has(row.email)) {
          fail('EMAIL_EXISTS', 'อีเมลนี้มีในระบบแล้ว');
        }
      }

      let departmentId: string | undefined;
      if (row.department_code) {
        // รหัสสาขาไม่ซ้ำเฉพาะภายในคณะ — ถ้าซ้ำข้ามคณะต้องให้ผู้ใช้แก้ก่อน
        const matches = departments.filter(
          (item) => lower(item.code) === lower(row.department_code),
        );
        if (matches.length === 0) {
          fail(
            'DEPARTMENT_NOT_FOUND',
            `ไม่พบรหัสสาขา “${row.department_code}” ในระบบ`,
          );
        } else if (matches.length > 1) {
          fail(
            'DEPARTMENT_AMBIGUOUS',
            `รหัสสาขา “${row.department_code}” ซ้ำกันหลายคณะ`,
          );
        } else {
          departmentId = matches[0].id;
        }
      }

      const teams = this.checkTeams(
        row,
        departmentId,
        courses,
        existingTeams,
        fail,
      );

      const result: StudentImportRowResultModel = {
        row_number: row.row_number,
        student_code: row.student_code,
        name: row.name,
        status: errors.length ? 'invalid' : 'valid',
        errors,
        teams: teams.map((team) => ({
          name: team.name,
          course_code: team.course_code,
          role_code: team.role_code,
          position: team.position,
          is_new: !team.group_id,
          ...(team.group_id ? { group_id: team.group_id } : {}),
        })),
      };
      if (errors.length || !departmentId) return { result };
      return {
        result,
        ready: {
          student_code: row.student_code,
          name: row.name,
          email: row.email,
          username: row.username,
          department_id: departmentId,
          admission_year: year,
          teams,
        },
      };
    });
  }

  /**
   * ตรวจคอลัมน์ทีม — ว่างทั้งหมด = ไม่เข้าทีม
   * หลายทีมคั่นด้วย | และรหัสวิชาเรียงคู่กัน (ใส่วิชาเดียว = ใช้กับทุกทีม)
   * บทบาท/ตำแหน่งใช้กับทุกทีมในแถว
   */
  private checkTeams(
    row: {
      row_number: number;
      course_code: string;
      team_name: string;
      team_role: string;
      team_position: string;
    },
    departmentId: string | undefined,
    courses: {
      id: string;
      course_code: string;
      assessment_type: string;
      department_id: string;
      departments: { code: string };
    }[],
    existingTeams: Map<string, Set<string>>,
    fail: (code: string, message: string) => void,
  ): ReadyTeam[] {
    // ไม่ใส่ทีมเลย = ไม่เข้าทีม • ใส่ช่องใดช่องหนึ่งแล้ว ต้องกรอกครบทั้ง 4 ช่อง (G–J)
    if (TEAM_FIELDS.every(({ field }) => !row[field])) return [];
    const missing = TEAM_FIELDS.filter(({ field }) => !row[field]).map(
      ({ label, column }) => `${label} (${column}${row.row_number})`,
    );
    if (missing.length) {
      fail(
        'TEAM_INCOMPLETE',
        `ใส่ทีมแล้วต้องกรอกให้ครบ ยังไม่ได้กรอก: ${missing.join(', ')}`,
      );
      return [];
    }
    const names = splitPipe(row.team_name);
    const codes = splitPipe(row.course_code);
    if (codes.length !== 1 && codes.length !== names.length) {
      fail(
        'TEAM_COURSE_MISMATCH',
        'จำนวนรหัสวิชาต้องเท่ากับจำนวนทีม (หรือใส่วิชาเดียวให้ใช้กับทุกทีม)',
      );
      return [];
    }
    const roleCode: TeamRoleCode | undefined =
      TEAM_ROLE_LABELS[row.team_role] ??
      TEAM_ROLE_LABELS[row.team_role.toLowerCase()];
    if (!roleCode) {
      fail(
        'TEAM_ROLE_INVALID',
        `บทบาท “${row.team_role}” ไม่ถูกต้อง — นักศึกษาเป็นได้แค่ สมาชิก หรือ หัวหน้ากลุ่ม`,
      );
    }

    const teams: ReadyTeam[] = [];
    const seen = new Set<string>();
    names.forEach((name, index) => {
      const code = codes.length === 1 ? codes[0] : codes[index];
      const course = courses.find(
        (item) => lower(item.course_code) === lower(code),
      );
      if (!course) {
        fail('COURSE_NOT_FOUND', `ไม่พบรหัสวิชา “${code}” ในระบบ`);
        return;
      }
      // นักศึกษาเข้าทีมได้เฉพาะวิชาของสาขาตัวเอง (กติกาเดียวกับหน้ากลุ่ม/ทีม)
      if (departmentId && course.department_id !== departmentId) {
        fail(
          'COURSE_DEPARTMENT_MISMATCH',
          `รายวิชา “${course.course_code}” เป็นของสาขา ${course.departments.code} ไม่ตรงกับสาขาของนักศึกษา`,
        );
        return;
      }
      const key = teamKey(course.id, name);
      if (seen.has(key)) {
        fail('TEAM_DUPLICATE_IN_ROW', `ใส่ทีม “${name}” ซ้ำในแถวเดียวกัน`);
        return;
      }
      seen.add(key);
      const matches = existingTeams.get(key);
      if (matches && matches.size > 1) {
        fail(
          'TEAM_AMBIGUOUS',
          `ชื่อทีม “${name}” ซ้ำกันหลายทีมในวิชา ${course.course_code} กรุณาแก้ชื่อทีมในหน้ากลุ่ม/ทีมก่อน`,
        );
        return;
      }
      if (!roleCode) return;
      teams.push({
        course_id: course.id,
        course_code: course.course_code,
        name,
        ...(matches ? { group_id: [...matches][0] } : {}),
        role_code: roleCode,
        position: row.team_position || null,
      });
    });
    return teams;
  }

  private summarize(
    rows: StudentImportRowResultModel[],
  ): StudentImportResultModel {
    const succeeded = rows.filter(
      (row) => row.status === 'valid' || row.status === 'created',
    ).length;
    return {
      total: rows.length,
      succeeded,
      failed: rows.length - succeeded,
      rows,
    };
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

  /** รหัสผ่านชั่วคราว 14 ตัว มีตัวใหญ่ ตัวเล็ก ตัวเลข และสัญลักษณ์ */
  private temporaryPassword(): string {
    const body = Array.from(
      randomBytes(10),
      (value) => PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length],
    ).join('');
    return `P${body}a1!`;
  }
}
