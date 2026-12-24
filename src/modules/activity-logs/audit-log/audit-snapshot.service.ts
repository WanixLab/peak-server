import { Injectable, Logger } from '@nestjs/common';
import { formatRequestNo } from '../../other/support/support-request-no.util';
import { PrismaService } from '../../../database/prisma.service';
import type { AuditLogChange } from './interfaces/record-audit-log.interface';
import {
  AuditValues,
  auditDate,
  auditDateTime,
  auditList,
  auditText,
} from './utils/audit-value.util';

/** สภาพข้อมูล ณ ขณะหนึ่ง แปลง id เป็นชื่อที่อ่านได้แล้ว */
export interface AuditSnapshot {
  /** ชื่อที่ใช้เรียกข้อมูลนี้ เช่น "CS101 Programming" */
  label: string;
  /** ยังไม่ถูกลบ */
  active: boolean;
  values: AuditValues;
}

type Loader = (id: string) => Promise<AuditSnapshot | null>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const active = { where: { is_active: true } };
const byOrder = { ...active, orderBy: { sort_order: 'asc' as const } };
const nameOnly = { select: { name: true } };

const SUPPORT_STATUS_LABELS: Record<string, string> = {
  NEW: 'คำขอใหม่',
  IN_PROGRESS: 'กำลังดำเนินการ',
  RESOLVED: 'แก้ไขแล้ว',
  CLOSED: 'ปิดเรื่อง',
};
const join = (...parts: (string | number | null | undefined)[]) =>
  parts.filter((part) => part !== null && part !== undefined).join(' ');

/**
 * ถ่ายสภาพข้อมูลก่อน/หลังทำรายการ เพื่อให้ audit บอกได้ว่าอะไรเปลี่ยนจากอะไรเป็นอะไร
 *
 * entity ใหม่ = เพิ่ม loader ตาม entityType ใน AUDIT_EVENT
 */
@Injectable()
export class AuditSnapshotService {
  private readonly logger = new Logger(AuditSnapshotService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** ไม่พบ / ไม่มี loader / อ่านพลาด → null (audit ต้องไม่ทำให้งานหลักล้ม) */
  async take(entityType?: string, id?: string): Promise<AuditSnapshot | null> {
    const loader = entityType ? this.loaders[entityType] : undefined;
    if (!loader || !id || !UUID.test(id)) return null;
    try {
      return await loader(id);
    } catch (error) {
      this.logger.warn(
        `Failed to snapshot ${entityType}: ` +
          (error instanceof Error ? error.message : String(error)),
      );
      return null;
    }
  }

  /** ชื่อปัจจุบันของข้อมูลหลายรายการ — ใช้กับ log เก่าที่ไม่ได้เก็บชื่อไว้ */
  async currentLabels(
    items: { type: string | null; id: string | null }[],
  ): Promise<Map<string, string>> {
    const idsByType = new Map<string, Set<string>>();
    for (const { type, id } of items) {
      if (!type || !id || !UUID.test(id) || !this.labelLoaders[type]) continue;
      idsByType.set(type, (idsByType.get(type) ?? new Set()).add(id));
    }
    const labels = new Map<string, string>();
    await Promise.all(
      [...idsByType].map(async ([type, ids]) => {
        try {
          for (const row of await this.labelLoaders[type]([...ids])) {
            labels.set(row.id, row.name);
          }
        } catch (error) {
          this.logger.warn(`Failed to label ${type}: ${String(error)}`);
        }
      }),
    );
    return labels;
  }

  private readonly labelLoaders: Record<
    string,
    (ids: string[]) => Promise<{ id: string; name: string }[]>
  > = (() => {
    const named = (ids: string[]) => ({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const labelled = (ids: string[]) => ({
      where: { id: { in: ids } },
      select: { id: true, label: true },
    });
    const titled = (ids: string[]) => ({
      where: { id: { in: ids } },
      select: { id: true, title: true },
    });
    const fromLabel = (rows: { id: string; label: string }[]) =>
      rows.map((row) => ({ id: row.id, name: row.label }));
    const fromTitle = (rows: { id: string; title: string }[]) =>
      rows.map((row) => ({ id: row.id, name: row.title }));
    const assignments = async (ids: string[]) =>
      fromTitle(await this.prisma.evaluation_assignments.findMany(titled(ids)));
    return {
      user: (ids: string[]) => this.prisma.user.findMany(named(ids)),
      group_permission: (ids: string[]) =>
        this.prisma.group_permissions.findMany(named(ids)),
      faculty: (ids: string[]) => this.prisma.faculties.findMany(named(ids)),
      department: (ids: string[]) =>
        this.prisma.departments.findMany(named(ids)),
      course: (ids: string[]) => this.prisma.courses.findMany(named(ids)),
      student: (ids: string[]) => this.prisma.students.findMany(named(ids)),
      group: (ids: string[]) => this.prisma.groups.findMany(named(ids)),
      evaluation_series: (ids: string[]) =>
        this.prisma.evaluation_series.findMany(named(ids)),
      evaluation_assignment: assignments,
      notification: assignments,
      form: (ids: string[]) => this.prisma.forms.findMany(named(ids)),
      form_version: async (ids: string[]) =>
        (
          await this.prisma.form_versions.findMany({
            where: { id: { in: ids } },
            select: { id: true, version_no: true, forms: nameOnly },
          })
        ).map((row) => ({
          id: row.id,
          name: `${row.forms.name} v${row.version_no}`,
        })),
      form_category: (ids: string[]) =>
        this.prisma.form_categories.findMany(named(ids)),
      form_tag: (ids: string[]) => this.prisma.form_tags.findMany(named(ids)),
      form_section: async (ids: string[]) =>
        fromLabel(await this.prisma.form_sections.findMany(labelled(ids))),
      form_field: async (ids: string[]) =>
        fromLabel(await this.prisma.form_fields.findMany(labelled(ids))),
      form_field_option: async (ids: string[]) =>
        fromLabel(await this.prisma.form_field_options.findMany(labelled(ids))),
      scoring_rubric: (ids: string[]) =>
        this.prisma.rubrics.findMany(named(ids)),
      rubric_criterion: async (ids: string[]) =>
        fromLabel(await this.prisma.rubric_criteria.findMany(labelled(ids))),
      rubric_level: async (ids: string[]) =>
        fromLabel(await this.prisma.rubric_levels.findMany(labelled(ids))),
      consent_topic: async (ids: string[]) =>
        fromTitle(await this.prisma.consent_topics.findMany(titled(ids))),
      support_channel: async (ids: string[]) =>
        fromTitle(await this.prisma.support_channels.findMany(titled(ids))),
      support_request: async (ids: string[]) =>
        (
          await this.prisma.support_requests.findMany({
            where: { id: { in: ids } },
            select: { id: true, request_no: true },
          })
        ).map((row) => ({
          id: row.id,
          name: formatRequestNo(row.request_no),
        })),
    };
  })();

  /** แปลงค่า id (เช่น status_id) เป็นชื่อ — ใช้กับค่าที่มาจาก request และ log เก่า */
  async resolveReferences<T extends AuditLogChange>(
    changes: T[],
  ): Promise<T[]> {
    const names = new Map<string, string>();
    for (const [field, load] of Object.entries(this.references)) {
      const ids = changes
        .filter((change) => change.field === field)
        .flatMap((change) => [change.oldValue, change.newValue])
        .flatMap((value) => value?.split('\n') ?? [])
        .filter((value) => UUID.test(value));
      if (!ids.length) continue;
      try {
        for (const row of await load([...new Set(ids)])) {
          names.set(row.id, row.name);
        }
      } catch (error) {
        this.logger.warn(`Failed to resolve ${field}: ${String(error)}`);
      }
    }
    if (!names.size) return changes;
    const text = (value?: string | null) =>
      value
        ?.split('\n')
        .map((line) => names.get(line) ?? line)
        .join('\n') ?? null;
    return changes.map((change) => ({
      ...change,
      oldValue: text(change.oldValue),
      newValue: text(change.newValue),
    }));
  }

  private readonly references: Record<
    string,
    (ids: string[]) => Promise<{ id: string; name: string }[]>
  > = (() => {
    const select = { id: true, name: true };
    const where = (ids: string[]) => ({ where: { id: { in: ids } }, select });
    const users = (ids: string[]) => this.prisma.user.findMany(where(ids));
    const courses = async (ids: string[]) =>
      (
        await this.prisma.courses.findMany({
          where: { id: { in: ids } },
          select: { ...select, course_code: true },
        })
      ).map((row) => ({ id: row.id, name: join(row.course_code, row.name) }));
    return {
      status_id: (ids: string[]) => this.prisma.statuses.findMany(where(ids)),
      user_type_id: (ids: string[]) =>
        this.prisma.user_types.findMany(where(ids)),
      faculty_id: (ids: string[]) => this.prisma.faculties.findMany(where(ids)),
      department_id: (ids: string[]) =>
        this.prisma.departments.findMany(where(ids)),
      course_id: courses,
      semester_id: (ids: string[]) =>
        this.prisma.semesters.findMany(where(ids)),
      series_id: (ids: string[]) =>
        this.prisma.evaluation_series.findMany(where(ids)),
      form_category_id: (ids: string[]) =>
        this.prisma.form_categories.findMany(where(ids)),
      form_version_id: (ids: string[]) =>
        this.prisma.form_versions.findMany(where(ids)),
      tag_ids: (ids: string[]) => this.prisma.form_tags.findMany(where(ids)),
      user_id: users,
      user_ids: users,
    };
  })();

  private readonly loaders: Record<string, Loader> = {
    user: async (id) => {
      const row = await this.prisma.user.findUnique({
        where: { id },
        include: {
          statuses: nameOnly,
          user_types: nameOnly,
        },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            username: row.username,
            name: row.name,
            email: row.email,
            user_type: row.user_types.name,
            status: row.statuses.name,
            profile_url: row.profile_url,
            must_change_password: String(row.must_change_password),
            locked_until: auditDateTime(row.locked_until),
          },
        }
      );
    },

    group_permission: async (id) => {
      const row = await this.prisma.group_permissions.findUnique({
        where: { id },
        include: {
          statuses: nameOnly,
          group_permission_users: { ...active, include: { users: nameOnly } },
          group_permission_details: {
            ...active,
            include: {
              menus: nameOnly,
              menu_actions: { select: { action_code: true } },
            },
          },
          group_permission_scopes: {
            ...active,
            include: { faculties: nameOnly, departments: nameOnly },
          },
        },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            name: row.name,
            description: row.description,
            status: row.statuses.name,
            members: auditList(
              row.group_permission_users.map((item) => item.users.name).sort(),
            ),
            menus: auditList(
              row.group_permission_details
                .map(
                  (item) =>
                    `${item.menus.name}: ${item.menu_actions.action_code}`,
                )
                .sort(),
            ),
            scopes: auditList(
              row.group_permission_scopes
                .map(
                  (item) => `${item.faculties.name} / ${item.departments.name}`,
                )
                .sort(),
            ),
          },
        }
      );
    },

    faculty: async (id) => {
      const row = await this.prisma.faculties.findUnique({ where: { id } });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            code: row.code,
            name: row.name,
            description: row.description,
          },
        }
      );
    },

    department: async (id) => {
      const row = await this.prisma.departments.findUnique({
        where: { id },
        include: { faculties: nameOnly },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            code: row.code,
            name: row.name,
            faculty: row.faculties.name,
            description: row.description,
          },
        }
      );
    },

    academic_term: async (id) => {
      const row = await this.prisma.academic_years.findUnique({
        where: { id },
        include: { semesters: { ...active, orderBy: { start_date: 'asc' } } },
      });
      return (
        row && {
          label: String(row.year),
          active: row.is_active,
          values: {
            year: String(row.year),
            semesters: auditList(
              row.semesters.map(
                (item) =>
                  `${item.name} (${auditDate(item.start_date)} ถึง ${auditDate(item.end_date)})`,
              ),
            ),
          },
        }
      );
    },

    course: async (id) => {
      const row = await this.prisma.courses.findUnique({
        where: { id },
        include: { statuses: nameOnly, departments: nameOnly },
      });
      return (
        row && {
          label: join(row.course_code, row.name),
          active: row.is_active,
          values: {
            course_code: row.course_code,
            name: row.name,
            department: row.departments.name,
            assessment_type: row.assessment_type,
            status: row.statuses.name,
            description: row.description,
          },
        }
      );
    },

    student: async (id) => {
      const row = await this.prisma.students.findUnique({
        where: { id },
        include: {
          statuses: nameOnly,
          departments: nameOnly,
          users: { select: { username: true } },
        },
      });
      return (
        row && {
          label: join(row.student_code, row.name),
          active: row.is_active,
          values: {
            student_code: row.student_code,
            name: row.name,
            department: row.departments.name,
            admission_year: String(row.admission_year),
            status: row.statuses.name,
            username: row.users.username,
          },
        }
      );
    },

    group: async (id) => {
      const row = await this.prisma.groups.findUnique({
        where: { id },
        include: {
          group_members: {
            ...active,
            include: {
              users: nameOnly,
              user_types: nameOnly,
              courses: { select: { course_code: true, name: true } },
            },
          },
        },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            name: row.name,
            description: row.description,
            course: auditList([
              ...new Set(
                row.group_members.map((item) =>
                  join(item.courses.course_code, item.courses.name),
                ),
              ),
            ]),
            members: auditList(
              row.group_members
                .map(
                  (item) =>
                    `${item.users.name} (${item.position ?? item.user_types.name})`,
                )
                .sort(),
            ),
          },
        }
      );
    },

    evaluation_assignment: (id) => this.assignment(id),
    // ส่งแจ้งเตือน: entity คือการมอบหมายที่ถูกทวง
    notification: (id) => this.assignment(id),

    assignment_evaluator: async (id) => {
      const row = await this.prisma.assignment_evaluators.findUnique({
        where: { id },
        include: { users: nameOnly, assignments: { select: { title: true } } },
      });
      return (
        row && {
          label: `${row.users.name} (${row.assignments.title})`,
          active: row.is_active,
          values: {
            evaluator: row.users.name,
            assignment: row.assignments.title,
            extended_due_at: auditDateTime(row.extended_due_at),
          },
        }
      );
    },

    evaluation_series: async (id) => {
      const row = await this.prisma.evaluation_series.findUnique({
        where: { id },
        include: {
          statuses: nameOnly,
          semesters: nameOnly,
          courses: { select: { course_code: true, name: true } },
          evaluation_assignments: {
            ...active,
            orderBy: { round_no: 'asc' },
            select: { round_no: true, title: true },
          },
        },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            code: row.code,
            name: row.name,
            description: row.description,
            course: join(row.courses.course_code, row.courses.name),
            semester: row.semesters?.name ?? null,
            total_rounds: auditText(row.total_rounds),
            score_method: row.score_method,
            status: row.statuses.name,
            rounds: auditList(
              row.evaluation_assignments.map(
                (item) => `ครั้งที่ ${item.round_no ?? '-'}: ${item.title}`,
              ),
            ),
          },
        }
      );
    },

    evaluation_task: (id) => this.evaluationTask(id),

    form: async (id) => {
      const row = await this.prisma.forms.findUnique({
        where: { id },
        include: {
          statuses: nameOnly,
          departments: nameOnly,
          form_categories: nameOnly,
          form_tag_maps: { ...active, include: { form_tags: nameOnly } },
        },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            code: row.code,
            name: row.name,
            description: row.description,
            status: row.statuses.name,
            department: row.departments?.name ?? null,
            form_category: row.form_categories?.name ?? null,
            is_template: String(row.is_template),
            is_private: String(row.is_private),
            tags: auditList(
              row.form_tag_maps.map((item) => item.form_tags.name).sort(),
            ),
          },
        }
      );
    },

    form_version: async (id) => {
      const row = await this.prisma.form_versions.findUnique({
        where: { id },
        include: {
          statuses: nameOnly,
          forms: nameOnly,
          form_sections: {
            ...byOrder,
            include: {
              form_fields: {
                ...byOrder,
                include: { form_field_options: byOrder },
              },
            },
          },
        },
      });
      return (
        row && {
          label: `${row.forms.name} v${row.version_no}`,
          active: row.is_active,
          values: {
            form: row.forms.name,
            version_no: String(row.version_no),
            name: row.name,
            description: row.description,
            status: row.statuses.name,
            published_at: auditDateTime(row.published_at),
            sections: auditList(row.form_sections.map((item) => item.label)),
            questions: auditList(
              row.form_sections.flatMap((section) =>
                section.form_fields.map((field) => {
                  const options = field.form_field_options
                    .map((option) =>
                      option.score === null
                        ? option.label
                        : `${option.label}=${option.score.toString()}`,
                    )
                    .join(', ');
                  return (
                    `${section.label} / ${field.label} [${field.field_type}]` +
                    (field.is_required ? ' (จำเป็น)' : '') +
                    (options ? ` ตัวเลือก: ${options}` : '')
                  );
                }),
              ),
            ),
          },
        }
      );
    },

    form_category: async (id) => {
      const row = await this.prisma.form_categories.findUnique({
        where: { id },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: { name: row.name, description: row.description },
        }
      );
    },

    form_tag: async (id) => {
      const row = await this.prisma.form_tags.findUnique({ where: { id } });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: { name: row.name, description: row.description },
        }
      );
    },

    form_section: async (id) => {
      const row = await this.prisma.form_sections.findUnique({
        where: { id },
        include: { form_versions: nameOnly },
      });
      return (
        row && {
          label: row.label,
          active: row.is_active,
          values: {
            form_version: row.form_versions.name,
            label: row.label,
            description: row.description,
            sort_order: String(row.sort_order),
          },
        }
      );
    },

    form_field: async (id) => {
      const row = await this.prisma.form_fields.findUnique({
        where: { id },
        include: {
          form_sections: { select: { label: true } },
          form_field_scoring: true,
        },
      });
      if (!row) return null;
      const scoring = row.form_field_scoring?.is_active
        ? row.form_field_scoring
        : null;
      return {
        label: row.label,
        active: row.is_active,
        values: {
          section: row.form_sections.label,
          label: row.label,
          field_code: row.field_code,
          field_type: row.field_type,
          description: row.description,
          placeholder: row.placeholder,
          default_value: row.default_value,
          is_required: String(row.is_required),
          is_read_only: String(row.is_read_only),
          sort_order: String(row.sort_order),
          scoring_type: scoring?.scoring_type ?? null,
          min_score: auditText(scoring?.min_score),
          max_score: auditText(scoring?.max_score),
          weight: auditText(scoring?.weight),
        },
      };
    },

    form_field_option: async (id) => {
      const row = await this.prisma.form_field_options.findUnique({
        where: { id },
        include: { form_fields: { select: { label: true } } },
      });
      return (
        row && {
          label: row.label,
          active: row.is_active,
          values: {
            question: row.form_fields.label,
            option_code: row.option_code,
            label: row.label,
            value: row.value,
            score: auditText(row.score),
            sort_order: String(row.sort_order),
          },
        }
      );
    },

    form_field_validation: async (id) => {
      const row = await this.prisma.form_field_validations.findUnique({
        where: { id },
        include: { form_fields: { select: { label: true } } },
      });
      return (
        row && {
          label: row.form_fields.label,
          active: row.is_active,
          values: {
            question: row.form_fields.label,
            validation_type: row.validation_type,
            value: row.value_text ?? auditText(row.value_number),
            error_message: row.error_message,
          },
        }
      );
    },

    form_field_condition: async (id) => {
      const row = await this.prisma.form_field_conditions.findUnique({
        where: { id },
        include: {
          form_fields_form_field_conditions_source_field_idToform_fields: {
            select: { label: true },
          },
          form_fields_form_field_conditions_target_field_idToform_fields: {
            select: { label: true },
          },
        },
      });
      if (!row) return null;
      const source =
        row.form_fields_form_field_conditions_source_field_idToform_fields
          .label;
      return {
        label: source,
        active: row.is_active,
        values: {
          source_question: source,
          operator: row.operator,
          compare_value: row.compare_value,
          action: row.action_type,
          target_question:
            row.form_fields_form_field_conditions_target_field_idToform_fields
              .label,
        },
      };
    },

    scoring_rubric: async (id) => {
      const row = await this.prisma.rubrics.findUnique({
        where: { id },
        include: {
          statuses: nameOnly,
          form_versions: nameOnly,
          rubric_criteria: byOrder,
        },
      });
      return (
        row && {
          label: row.name,
          active: row.is_active,
          values: {
            name: row.name,
            description: row.description,
            form_version: row.form_versions.name,
            status: row.statuses.name,
            formula_type: row.formula_type,
            scoring_mode: row.scoring_mode,
            pass_threshold: auditText(row.pass_threshold),
            criteria: auditList(
              row.rubric_criteria.map(
                (item) => `${item.label} (น้ำหนัก ${item.weight.toString()})`,
              ),
            ),
          },
        }
      );
    },

    rubric_criterion: async (id) => {
      const row = await this.prisma.rubric_criteria.findUnique({
        where: { id },
        include: {
          rubrics: nameOnly,
          form_fields: {
            select: { label: true, form_field_scoring: true },
          },
          rubric_levels: byOrder,
        },
      });
      if (!row) return null;
      const scoring = row.form_fields?.form_field_scoring;
      return {
        label: row.label,
        active: row.is_active,
        values: {
          rubric: row.rubrics.name,
          label: row.label,
          description: row.description,
          weight: row.weight.toString(),
          question: row.form_fields?.label ?? null,
          min_score: auditText(scoring?.min_score),
          max_score: auditText(scoring?.max_score),
          levels: auditList(
            row.rubric_levels.map(
              (item) => `${item.label} (${item.score.toString()} คะแนน)`,
            ),
          ),
        },
      };
    },

    rubric_level: async (id) => {
      const row = await this.prisma.rubric_levels.findUnique({
        where: { id },
        include: { rubric_criteria: { select: { label: true } } },
      });
      return (
        row && {
          label: row.label,
          active: row.is_active,
          values: {
            criterion: row.rubric_criteria.label,
            level_no: String(row.level_no),
            label: row.label,
            score: row.score.toString(),
            description: row.description,
          },
        }
      );
    },

    consent_topic: async (id) => {
      const row = await this.prisma.consent_topics.findUnique({
        where: { id },
      });
      return (
        row && {
          label: row.title,
          active: row.is_active,
          values: {
            code: row.code,
            title: row.title,
            content: row.content,
            version: String(row.version),
            is_required: String(row.is_required),
            is_published: String(row.is_published),
            sort_order: String(row.sort_order),
          },
        }
      );
    },

    support_channel: async (id) => {
      const row = await this.prisma.support_channels.findUnique({
        where: { id },
      });
      return (
        row && {
          label: row.title,
          active: row.is_active,
          values: {
            type: row.type,
            title: row.title,
            value: row.value,
            description: row.description,
            availability: row.availability,
            is_published: String(row.is_published),
            sort_order: String(row.sort_order),
          },
        }
      );
    },

    // ไม่เก็บชื่อ อีเมล และรายละเอียดของผู้ส่งลง audit
    support_request: async (id) => {
      const row = await this.prisma.support_requests.findUnique({
        where: { id },
      });
      return (
        row && {
          label: formatRequestNo(row.request_no),
          active: true,
          values: {
            status: SUPPORT_STATUS_LABELS[row.status] ?? row.status,
            resolution_note: row.resolution_note,
          },
        }
      );
    },
  };

  private async assignment(id: string): Promise<AuditSnapshot | null> {
    const row = await this.prisma.evaluation_assignments.findUnique({
      where: { id },
      include: {
        statuses: nameOnly,
        evaluation_series: nameOnly,
        courses: { select: { course_code: true, name: true } },
        form_versions: {
          select: { version_no: true, forms: nameOnly },
        },
        assignment_evaluators: { ...active, include: { users: nameOnly } },
        assignment_targets: {
          ...active,
          include: { students: nameOnly, groups: nameOnly, users: nameOnly },
        },
      },
    });
    return (
      row && {
        label: row.title,
        active: row.is_active,
        values: {
          title: row.title,
          description: row.description,
          course: join(row.courses.course_code, row.courses.name),
          form: `${row.form_versions.forms.name} v${row.form_versions.version_no}`,
          evaluation_type: row.evaluation_type,
          start_at: auditDateTime(row.start_at),
          due_at: auditDateTime(row.due_at),
          status: row.statuses.name,
          is_anonymous: String(row.is_anonymous),
          can_resubmit: String(row.can_resubmit),
          max_attempts: String(row.max_attempts),
          series: row.evaluation_series?.name ?? null,
          round_no: auditText(row.round_no),
          weight: auditText(row.weight),
          evaluators: auditList(
            row.assignment_evaluators.map((item) => item.users.name).sort(),
          ),
          targets: auditList(
            row.assignment_targets
              .map(
                (item) =>
                  item.students?.name ?? item.groups?.name ?? item.users?.name,
              )
              .sort(),
          ),
          closed_at: auditDateTime(row.closed_at),
          results_released_at: auditDateTime(row.results_released_at),
        },
      }
    );
  }

  /**
   * งานประเมิน + คำตอบที่ส่งล่าสุด
   * การประเมินแบบไม่ระบุตัวตนจะไม่เก็บผู้ถูกประเมิน คำตอบ และคะแนน
   * เพราะ audit ผูกกับชื่อผู้ทำรายการเสมอ
   */
  private async evaluationTask(id: string): Promise<AuditSnapshot | null> {
    const row = await this.prisma.evaluation_tasks.findUnique({
      where: { id },
      include: {
        statuses: nameOnly,
        assignment_matches: {
          include: {
            evaluation_assignments: {
              select: { title: true, is_anonymous: true },
            },
            assignment_targets: {
              include: {
                students: nameOnly,
                groups: nameOnly,
                users: nameOnly,
              },
            },
          },
        },
        evaluation_responses: {
          where: { is_active: true, submitted_at: { not: null } },
          orderBy: { attempt_no: 'desc' },
          take: 1,
          include: {
            evaluation_response_values: {
              ...active,
              include: {
                form_fields: {
                  select: {
                    label: true,
                    sort_order: true,
                    form_sections: {
                      select: { label: true, sort_order: true },
                    },
                  },
                },
                form_field_options: { select: { label: true } },
                evaluation_response_options: {
                  ...active,
                  include: { form_field_options: { select: { label: true } } },
                },
              },
            },
            evaluation_response_scores: {
              where: { is_active: true, rubric_level_id: { not: null } },
              include: {
                rubric_criteria: { select: { label: true } },
                rubric_levels: { select: { label: true } },
              },
            },
          },
        },
      },
    });
    if (!row) return null;

    const match = row.assignment_matches;
    const assignment = match.evaluation_assignments;
    const target =
      match.assignment_targets.students?.name ??
      match.assignment_targets.groups?.name ??
      match.assignment_targets.users?.name ??
      null;
    const response = row.evaluation_responses[0];
    const base: AuditValues = {
      assignment: assignment.title,
      status: row.statuses.name,
      extra_attempts: String(row.extra_attempts),
      attempt_no: auditText(response?.attempt_no),
    };
    if (assignment.is_anonymous) {
      return { label: assignment.title, active: row.is_active, values: base };
    }

    const values: AuditValues = {
      ...base,
      target,
      total_score:
        response?.total_score == null
          ? null
          : `${response.total_score.toString()}/${response.max_score?.toString() ?? '-'}`,
    };
    const put = (name: string, value: string | null) => {
      const field = name.slice(0, 240);
      let key = field;
      for (let n = 2; key in values; n += 1) key = `${field} (${n})`;
      values[key] = value;
    };
    const answers = [...(response?.evaluation_response_values ?? [])].sort(
      (a, b) =>
        a.form_fields.form_sections.sort_order -
          b.form_fields.form_sections.sort_order ||
        a.form_fields.sort_order - b.form_fields.sort_order,
    );
    for (const answer of answers) {
      put(
        `${answer.form_fields.form_sections.label} / ${answer.form_fields.label}`,
        answer.form_field_options?.label ??
          auditList(
            answer.evaluation_response_options.map(
              (item) => item.form_field_options.label,
            ),
          ) ??
          answer.value_text ??
          auditText(answer.value_number) ??
          auditText(answer.value_boolean) ??
          auditDate(answer.value_date) ??
          auditDateTime(answer.value_datetime),
      );
    }
    for (const score of response?.evaluation_response_scores ?? []) {
      put(
        `เกณฑ์: ${score.rubric_criteria?.label ?? '-'}`,
        `${score.rubric_levels?.label ?? '-'} (${score.raw_score.toString()}/${score.max_score.toString()})`,
      );
    }
    return {
      label: target ? `${target} (${assignment.title})` : assignment.title,
      active: row.is_active,
      values,
    };
  }
}
