import { PrismaService } from '../../../database/prisma.service';
import { ListTeamMembersDto } from './dto/list-team-members.dto';
import { PagedTeamMembersModel } from './entity/team-member.model';

/** ลำดับบทบาท: หัวหน้ากลุ่มขึ้นก่อน (advisorFirst = ที่ปรึกษานำหน้าหัวหน้า) */
const rankOf = (role: string, advisorFirst: boolean) => {
  if (role === 'LEADER') return 1;
  return role === 'ADVISOR' && advisorFirst ? 0 : 2;
};

/**
 * สมาชิกของกลุ่มในรายวิชาหนึ่ง ทีละหน้า — ผู้เรียกต้องตรวจสิทธิ์เข้าถึงเอง
 * กลุ่มหนึ่งมีสมาชิกไม่กี่สิบคน จึงเรียงชื่อภาษาไทยและกรองในหน่วยความจำ แล้วส่งเฉพาะหน้าที่ขอ
 */
export async function findTeamMembers(
  prisma: PrismaService,
  groupId: string,
  courseId: string,
  query: ListTeamMembersDto,
  { advisorFirst = false }: { advisorFirst?: boolean } = {},
): Promise<PagedTeamMembersModel> {
  const rows = await prisma.group_members.findMany({
    where: {
      group_id: groupId,
      course_id: courseId,
      is_active: true,
      users: { is_active: true },
    },
    select: {
      user_id: true,
      position: true,
      user_types: { select: { code: true, name: true } },
      users: {
        select: {
          username: true,
          name: true,
          profile_url: true,
          students: {
            select: { student_code: true, name: true, is_active: true },
          },
        },
      },
    },
  });
  const members = rows
    .map(({ users, user_types, ...row }) => {
      const student = users.students?.is_active ? users.students : null;
      return {
        user_id: row.user_id,
        code: student?.student_code ?? '',
        username: users.username,
        name: student?.name ?? users.name,
        profile_url: users.profile_url,
        role: user_types.code,
        role_name: user_types.name,
        position: row.position,
      };
    })
    .sort(
      (a, b) =>
        rankOf(a.role, advisorFirst) - rankOf(b.role, advisorFirst) ||
        a.name.localeCompare(b.name, 'th') ||
        a.user_id.localeCompare(b.user_id),
    );

  const keyword = query.keyword?.trim().toLocaleLowerCase();
  const matched = members.filter(
    (m) =>
      (!query.role || m.role === query.role) &&
      (!keyword ||
        [m.name, m.code, m.role_name, m.position]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase()
          .includes(keyword)),
  );
  const start = query.page * query.page_size;
  return {
    items: matched.slice(start, start + query.page_size),
    total_count: matched.length,
    member_count: members.length,
    roles: [
      ...new Map(
        members.map((m) => [m.role, { code: m.role, name: m.role_name }]),
      ).values(),
    ],
  };
}
