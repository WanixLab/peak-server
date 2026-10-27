import { Prisma } from '@prisma/client';

type AuditStamp = { updated_at: Date; updated_by: string };

/**
 * ปิดนักศึกษาของบัญชีนี้ + เอาบัญชีออกจากทุกกลุ่ม (ทุกรายวิชา)
 * กลุ่มที่ไม่เหลือสมาชิกเลยจะถูกปิดตาม (กติกาเดียวกับลบกลุ่ม)
 * ใช้ทั้งตอนลบนักศึกษา และตอนลบบัญชีผู้ใช้ — ต้องเรียกใน transaction เดียวกับการลบหลัก
 */
export async function deactivateStudentOfUser(
  tx: Prisma.TransactionClient,
  userId: string,
  audit: AuditStamp,
): Promise<void> {
  const memberships = await tx.group_members.findMany({
    where: { user_id: userId, is_active: true },
    select: { group_id: true },
  });
  await tx.group_members.updateMany({
    where: { user_id: userId, is_active: true },
    data: { is_active: false, ...audit },
  });
  const groupIds = [...new Set(memberships.map((row) => row.group_id))];
  if (groupIds.length) {
    await tx.groups.updateMany({
      where: {
        id: { in: groupIds },
        is_active: true,
        group_members: { none: { is_active: true } },
      },
      data: { is_active: false, ...audit },
    });
  }
  await tx.students.updateMany({
    where: { user_id: userId, is_active: true },
    data: { is_active: false, ...audit },
  });
}
