import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../../database/prisma.service';

/**
 * เจ้าของข้อมูล (created_by) ของแต่ละชนิด ใช้กับกติกา "มีแค่ CREATE แก้ได้เฉพาะของที่ตัวเองสร้าง"
 * ข้อมูลย่อยของแบบฟอร์ม (เวอร์ชัน ส่วน คำถาม Rubric ฯลฯ) นับเจ้าของจากแบบฟอร์มต้นทาง
 *
 * เพิ่มชนิดใหม่: เพิ่ม key + SQL ที่คืน created_by 1 แถว
 */
const FORM = Prisma.sql`JOIN forms f ON f.id = v.form_id`;
const VERSION_OF_SECTION = Prisma.sql`JOIN form_versions v ON v.id = s.form_version_id ${FORM}`;
const SECTION_OF_FIELD = Prisma.sql`JOIN form_sections s ON s.id = fd.form_section_id ${VERSION_OF_SECTION}`;

const OWNER_SQL = {
  course: (id: string) =>
    Prisma.sql`SELECT created_by FROM courses WHERE id::text = ${id}`,
  student: (id: string) =>
    Prisma.sql`SELECT created_by FROM students WHERE id::text = ${id}`,
  group: (id: string) =>
    Prisma.sql`SELECT created_by FROM groups WHERE id::text = ${id}`,
  department: (id: string) =>
    Prisma.sql`SELECT created_by FROM departments WHERE id::text = ${id}`,
  faculty: (id: string) =>
    Prisma.sql`SELECT created_by FROM faculties WHERE id::text = ${id}`,
  series: (id: string) =>
    Prisma.sql`SELECT created_by FROM evaluation_series WHERE id::text = ${id}`,
  assignment: (id: string) =>
    Prisma.sql`SELECT created_by FROM evaluation_assignments WHERE id::text = ${id}`,
  user: (id: string) =>
    Prisma.sql`SELECT created_by FROM users WHERE id::text = ${id}`,
  groupPermission: (id: string) =>
    Prisma.sql`SELECT created_by FROM group_permissions WHERE id::text = ${id}`,
  category: (id: string) =>
    Prisma.sql`SELECT created_by FROM form_categories WHERE id::text = ${id}`,
  tag: (id: string) =>
    Prisma.sql`SELECT created_by FROM form_tags WHERE id::text = ${id}`,
  form: (id: string) =>
    Prisma.sql`SELECT created_by FROM forms WHERE id::text = ${id}`,
  version: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM form_versions v ${FORM} WHERE v.id::text = ${id}`,
  section: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM form_sections s ${VERSION_OF_SECTION} WHERE s.id::text = ${id}`,
  field: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM form_fields fd ${SECTION_OF_FIELD} WHERE fd.id::text = ${id}`,
  option: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM form_field_options x JOIN form_fields fd ON fd.id = x.field_id ${SECTION_OF_FIELD} WHERE x.id::text = ${id}`,
  validation: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM form_field_validations x JOIN form_fields fd ON fd.id = x.field_id ${SECTION_OF_FIELD} WHERE x.id::text = ${id}`,
  condition: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM form_field_conditions x JOIN form_fields fd ON fd.id = x.source_field_id ${SECTION_OF_FIELD} WHERE x.id::text = ${id}`,
  rubric: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM rubrics r JOIN form_versions v ON v.id = r.form_version_id ${FORM} WHERE r.id::text = ${id}`,
  criterion: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM rubric_criteria c JOIN rubrics r ON r.id = c.rubric_id JOIN form_versions v ON v.id = r.form_version_id ${FORM} WHERE c.id::text = ${id}`,
  level: (id: string) =>
    Prisma.sql`SELECT f.created_by FROM rubric_levels l JOIN rubric_criteria c ON c.id = l.rubric_criteria_id JOIN rubrics r ON r.id = c.rubric_id JOIN form_versions v ON v.id = r.form_version_id ${FORM} WHERE l.id::text = ${id}`,
} as const;

export type OwnerKind = keyof typeof OWNER_SQL;

/** ระบุว่าจะหาเจ้าของจาก route param ไหน (ค่าเริ่มต้น `id`) */
export interface OwnerLookup {
  kind: OwnerKind;
  param?: string;
}

/** created_by ของข้อมูล (null = ไม่พบ) */
export async function ownerOf(
  prisma: PrismaService,
  kind: OwnerKind,
  id: string,
): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ created_by: string | null }[]>(
    OWNER_SQL[kind](id),
  );
  return rows[0]?.created_by ?? null;
}
