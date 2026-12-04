import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resolveAppEnv } from '../../../config/app-settings';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import type { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';

type Tx = Prisma.TransactionClient;

/** ยกเลิก transaction ของการนับ (dry run) หลังนับเสร็จ */
class DryRun extends Error {
  constructor(readonly counts: Record<string, number>) {
    super('dry run');
  }
}

@Injectable()
export class TestDataService {
  private readonly logger = new Logger(TestDataService.name);

  constructor(private readonly prisma: PrismaService) {}

  async summary(usernames: string[], actor: AuthUser) {
    await this.assertAllowed(usernames, actor);
    try {
      await this.run(usernames, true);
    } catch (error) {
      if (error instanceof DryRun) {
        return ServiceResponse.ok(
          this.result(error.counts),
          'Test data summary retrieved successfully',
        );
      }
      throw error;
    }
    throw new Error('unreachable');
  }

  async purge(usernames: string[], actor: AuthUser) {
    await this.assertAllowed(usernames, actor);
    const counts = await this.run(usernames, false);
    const result = this.result(counts);
    this.logger.warn(
      `Test data purged by ${actor.username} for [${usernames.join(', ')}]: ${result.total} rows`,
    );
    return ServiceResponse.ok(result, 'Test data purged successfully');
  }

  private result(counts: Record<string, number>) {
    const tables = Object.fromEntries(
      Object.entries(counts).filter(([, count]) => count > 0),
    );
    const total = Object.values(tables).reduce((sum, count) => sum + count, 0);
    return { total, tables };
  }

  private async assertAllowed(
    usernames: string[],
    actor: AuthUser,
  ): Promise<void> {
    if (resolveAppEnv() === 'production') throw new NotFoundException();
    if (usernames.every((username) => username === actor.username)) return;
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: { user_types: { select: { code: true } } },
    });
    if (user?.user_types.code.toUpperCase() !== 'ADMIN') {
      throw new ForbiddenException(
        'Only ADMIN can purge test data of other accounts',
      );
    }
  }

  private async run(usernames: string[], dryRun: boolean) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const counts = await this.purgeIn(tx, usernames);
          if (dryRun) throw new DryRun(counts);
          return counts;
        },
        { maxWait: 10_000, timeout: 15 * 60_000 },
      );
    } catch (error) {
      if (error instanceof DryRun) throw error;

      const message = error instanceof Error ? error.message : String(error);
      if (/foreign key|violates/i.test(message)) {
        throw new ConflictException(
          `ล้างข้อมูลทดสอบไม่สำเร็จ ไม่มีอะไรถูกลบ — มีข้อมูลอื่นอ้างถึงข้อมูลทดสอบอยู่: ${message.split('\n').pop()}`,
        );
      }
      throw error;
    }
  }

  private async purgeIn(
    tx: Tx,
    usernames: string[],
  ): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    const exec = (sql: string) => tx.$executeRawUnsafe(sql);
    const set = (name: string, select: string) =>
      exec(`CREATE TEMP TABLE ${name} ON COMMIT DROP AS ${select}`);
    const add = (name: string, select: string) =>
      exec(
        `INSERT INTO ${name} SELECT DISTINCT s.id FROM (${select}) s WHERE s.id NOT IN (SELECT id FROM ${name})`,
      );
    const remove = async (table: string, where: string) => {
      counts[table] =
        (counts[table] ?? 0) +
        (await exec(`DELETE FROM ${table} WHERE ${where}`));
    };
    const ids = (name: string) => `(SELECT id FROM ${name})`;

    await tx.$executeRaw`CREATE TEMP TABLE purge_requested ON COMMIT DROP AS
      SELECT id, username FROM users WHERE username = ANY(${usernames}::text[])`;
    await exec(
      `CREATE TEMP TABLE purge_accounts ON COMMIT DROP AS SELECT id, username FROM purge_requested`,
    );
    for (let level = 0; level < 3; level += 1) {
      await exec(`INSERT INTO purge_accounts
        SELECT id, username FROM users
        WHERE created_by IN (SELECT username FROM purge_accounts)
          AND id NOT IN (SELECT id FROM purge_accounts)`);
    }
    const byTest = `created_by IN (SELECT username FROM purge_accounts)`;
    const closedByTest = `is_active = false AND ${byTest}`;

    await set(
      'purge_users',
      `SELECT id FROM users WHERE ${closedByTest} AND id NOT IN (SELECT id FROM purge_requested)`,
    );
    for (const [name, table] of [
      ['purge_faculties', 'faculties'],
      ['purge_departments', 'departments'],
      ['purge_years', 'academic_years'],
      ['purge_semesters', 'semesters'],
      ['purge_courses', 'courses'],
      ['purge_groups', 'groups'],
      ['purge_students', 'students'],
      ['purge_permissions', 'group_permissions'],
      ['purge_categories', 'form_categories'],
      ['purge_forms', 'forms'],
      ['purge_tags', 'form_tags'],
      ['purge_series', 'evaluation_series'],
      ['purge_assignments', 'evaluation_assignments'],
      ['purge_topics', 'consent_topics'],
    ]) {
      await set(name, `SELECT id FROM ${table} WHERE ${closedByTest}`);
    }

    await add(
      'purge_departments',
      `SELECT id FROM departments WHERE ${byTest} AND faculty_id IN ${ids('purge_faculties')}`,
    );
    await add(
      'purge_semesters',
      `SELECT id FROM semesters WHERE ${byTest} AND academic_year_id IN ${ids('purge_years')}`,
    );
    await add(
      'purge_courses',
      `SELECT id FROM courses WHERE ${byTest} AND department_id IN ${ids('purge_departments')}`,
    );
    await add(
      'purge_students',
      `SELECT id FROM students WHERE ${byTest}
        AND (department_id IN ${ids('purge_departments')} OR user_id IN ${ids('purge_users')})`,
    );
    await add(
      'purge_forms',
      `SELECT id FROM forms WHERE ${byTest}
        AND (department_id IN ${ids('purge_departments')} OR form_category_id IN ${ids('purge_categories')})`,
    );
    await add(
      'purge_series',
      `SELECT id FROM evaluation_series WHERE ${byTest}
        AND (course_id IN ${ids('purge_courses')} OR semester_id IN ${ids('purge_semesters')})`,
    );
    await set(
      'purge_versions',
      `SELECT id FROM form_versions WHERE form_id IN ${ids('purge_forms')}`,
    );
    await add(
      'purge_assignments',
      `SELECT id FROM evaluation_assignments WHERE ${byTest} AND (
          course_id IN ${ids('purge_courses')}
          OR series_id IN ${ids('purge_series')}
          OR form_version_id IN ${ids('purge_versions')}
          OR id IN (SELECT assignment_id FROM assignment_targets
                    WHERE student_id IN ${ids('purge_students')} OR group_id IN ${ids('purge_groups')} OR user_id IN ${ids('purge_users')})
          OR id IN (SELECT assignment_id FROM assignment_evaluators WHERE user_id IN ${ids('purge_users')}))`,
    );

    await set(
      'purge_evaluators',
      `SELECT id FROM assignment_evaluators WHERE assignment_id IN ${ids('purge_assignments')}`,
    );
    await set(
      'purge_targets',
      `SELECT id FROM assignment_targets WHERE assignment_id IN ${ids('purge_assignments')}`,
    );
    await set(
      'purge_matches',
      `SELECT id FROM assignment_matches WHERE assignment_id IN ${ids('purge_assignments')}
         OR assignment_evaluator_id IN ${ids('purge_evaluators')} OR assignment_target_id IN ${ids('purge_targets')}`,
    );
    await set(
      'purge_tasks',
      `SELECT id FROM evaluation_tasks WHERE assignment_match_id IN ${ids('purge_matches')}`,
    );
    await set(
      'purge_responses',
      `SELECT id FROM evaluation_responses WHERE evaluation_task_id IN ${ids('purge_tasks')}`,
    );
    await set(
      'purge_values',
      `SELECT id FROM evaluation_response_values WHERE evaluation_response_id IN ${ids('purge_responses')}`,
    );
    await set(
      'purge_results',
      `SELECT id FROM evaluation_results WHERE assignment_id IN ${ids('purge_assignments')}
         OR assignment_target_id IN ${ids('purge_targets')}`,
    );
    await remove(
      'evaluation_response_options',
      `response_value_id IN ${ids('purge_values')}`,
    );
    await remove('evaluation_response_values', `id IN ${ids('purge_values')}`);
    await remove(
      'evaluation_response_scores',
      `evaluation_response_id IN ${ids('purge_responses')}`,
    );
    await remove('evaluation_responses', `id IN ${ids('purge_responses')}`);
    await remove('evaluation_tasks', `id IN ${ids('purge_tasks')}`);
    await remove(
      'evaluation_result_details',
      `evaluation_result_id IN ${ids('purge_results')}`,
    );
    await remove('evaluation_results', `id IN ${ids('purge_results')}`);
    await remove(
      'assignment_evaluator_criteria',
      `assignment_evaluator_id IN ${ids('purge_evaluators')}`,
    );
    await remove('assignment_matches', `id IN ${ids('purge_matches')}`);
    for (const table of [
      'assignment_evaluator_rules',
      'assignment_target_rules',
      'assignment_matching_rules',
    ]) {
      await remove(table, `assignment_id IN ${ids('purge_assignments')}`);
    }
    await remove('assignment_evaluators', `id IN ${ids('purge_evaluators')}`);
    await remove('assignment_targets', `id IN ${ids('purge_targets')}`);
    await remove('evaluation_assignments', `id IN ${ids('purge_assignments')}`);
    await remove('evaluation_series', `id IN ${ids('purge_series')}`);

    await set(
      'purge_rubrics',
      `SELECT id FROM rubrics WHERE form_version_id IN ${ids('purge_versions')}`,
    );
    await set(
      'purge_sections',
      `SELECT id FROM form_sections WHERE form_version_id IN ${ids('purge_versions')}`,
    );
    await set(
      'purge_fields',
      `SELECT id FROM form_fields WHERE form_section_id IN ${ids('purge_sections')}`,
    );
    await set(
      'purge_criteria',
      `SELECT id FROM rubric_criteria WHERE rubric_id IN ${ids('purge_rubrics')} OR field_id IN ${ids('purge_fields')}`,
    );
    await remove(
      'rubric_levels',
      `rubric_criteria_id IN ${ids('purge_criteria')}`,
    );
    await remove('rubric_criteria', `id IN ${ids('purge_criteria')}`);
    await remove('rubrics', `id IN ${ids('purge_rubrics')}`);
    await remove(
      'form_field_conditions',
      `source_field_id IN ${ids('purge_fields')} OR target_field_id IN ${ids('purge_fields')}`,
    );
    for (const table of [
      'form_field_options',
      'form_field_scoring',
      'form_field_validations',
    ]) {
      await remove(table, `field_id IN ${ids('purge_fields')}`);
    }
    await remove('form_fields', `id IN ${ids('purge_fields')}`);
    await remove('form_sections', `id IN ${ids('purge_sections')}`);
    await remove(
      'form_tag_maps',
      `form_id IN ${ids('purge_forms')} OR tag_id IN ${ids('purge_tags')}`,
    );
    await remove('form_versions', `id IN ${ids('purge_versions')}`);
    await remove('forms', `id IN ${ids('purge_forms')}`);
    await remove('form_tags', `id IN ${ids('purge_tags')}`);
    await remove('form_categories', `id IN ${ids('purge_categories')}`);

    await remove(
      'group_members',
      `group_id IN ${ids('purge_groups')} OR course_id IN ${ids('purge_courses')} OR user_id IN ${ids('purge_users')}`,
    );
    await remove('groups', `id IN ${ids('purge_groups')}`);
    await remove('students', `id IN ${ids('purge_students')}`);
    await remove('courses', `id IN ${ids('purge_courses')}`);
    for (const table of [
      'group_permission_details',
      'group_permission_scopes',
      'group_permission_users',
    ]) {
      await remove(table, `group_permission_id IN ${ids('purge_permissions')}`);
    }
    await remove('group_permission_users', `user_id IN ${ids('purge_users')}`);
    await remove('group_permissions', `id IN ${ids('purge_permissions')}`);
    // ถึงตรงนี้แถวที่จะลบถูกลบไปแล้ว — สาขา / คณะที่ยังมีแถวอื่นอ้างถึงอยู่ (เช่น แบบฟอร์มที่บัญชีอื่นสร้างไว้ใต้สาขาทดสอบ)
    // ต้องเก็บไว้ ไม่งั้น foreign key ทำให้ทั้ง transaction ล้มและไม่มีอะไรถูกลบเลย
    const keepReferenced = async (purgeSet: string, refs: string[][]) => {
      for (const [table, column, extra = ''] of refs) {
        await exec(
          `DELETE FROM ${purgeSet} WHERE id IN (SELECT ${column} FROM ${table} WHERE ${column} IS NOT NULL ${extra})`,
        );
      }
    };
    await keepReferenced('purge_departments', [
      ['forms', 'department_id'],
      ['courses', 'department_id'],
      ['students', 'department_id'],
      ['group_permission_scopes', 'department_id'],
      ['assignment_evaluator_rules', 'department_id'],
      ['assignment_target_rules', 'department_id'],
    ]);
    await keepReferenced('purge_faculties', [
      [
        'departments',
        'faculty_id',
        `AND id NOT IN ${ids('purge_departments')}`,
      ],
      ['group_permission_scopes', 'faculty_id'],
      ['assignment_evaluator_rules', 'faculty_id'],
      ['assignment_target_rules', 'faculty_id'],
    ]);
    await remove('departments', `id IN ${ids('purge_departments')}`);
    await remove('faculties', `id IN ${ids('purge_faculties')}`);
    await remove('semesters', `id IN ${ids('purge_semesters')}`);
    await remove('academic_years', `id IN ${ids('purge_years')}`);
    await remove(
      'user_consents',
      `consent_topic_id IN ${ids('purge_topics')} OR user_id IN ${ids('purge_users')}`,
    );
    await remove('consent_topics', `id IN ${ids('purge_topics')}`);

    const accounts = `(SELECT id FROM purge_accounts)`;
    await remove('notifications', `user_id IN ${accounts}`);
    await remove('user_auth_logs', `user_id IN ${accounts}`);
    await remove(
      'audit_log_details',
      `audit_log_id IN (SELECT id FROM audit_logs WHERE actor_id IN (SELECT id::text FROM purge_accounts))`,
    );
    await remove(
      'audit_logs',
      `actor_id IN (SELECT id::text FROM purge_accounts)`,
    );
    await remove(
      'user_sessions',
      `user_id IN ${ids('purge_users')}
        OR (user_id IN ${accounts} AND (revoked_at IS NOT NULL OR expires_at < now()))`,
    );
    await remove('password_reset_tokens', `user_id IN ${ids('purge_users')}`);
    await remove('users', `id IN ${ids('purge_users')}`);

    return counts;
  }
}
