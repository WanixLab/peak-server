import { Injectable } from '@nestjs/common';
import { nowLocal } from '../../../common/time.util';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { AuthUser } from '../../authentication/auth/decorators/current-user.decorator';
import {
  MyScoresModel,
  MyScoreTargetOptionModel,
} from './entity/my-score.model';
import { toMyScoreItem } from './mapper/my-score.mapper';
import {
  myMembershipSelect,
  myMembershipWhere,
  myTargetSelect,
  myTargetWhere,
} from './select/my-score.select';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  ping(): ServiceResponse<string> {
    return ServiceResponse.ok('dashboard service is alive');
  }

  /**
   * ผลการประเมินของผู้ใช้ที่ login อยู่ — งานที่ตัวเองถูกประเมินรายคน
   * และงานของกลุ่มที่เป็นสมาชิก (เฉพาะงานในวิชาเดียวกับที่เป็นสมาชิกกลุ่ม)
   */
  async findMyScores(actor: AuthUser): Promise<ServiceResponse<MyScoresModel>> {
    const [student, memberships] = await Promise.all([
      this.prisma.students.findFirst({
        where: { user_id: actor.userId, is_active: true },
        select: { id: true, student_code: true, name: true },
      }),
      this.prisma.group_members.findMany({
        where: myMembershipWhere(actor.userId),
        select: myMembershipSelect,
      }),
    ]);

    // กลุ่มเดียวอาจอยู่หลายวิชา — แสดงเป็นตัวเลือกเดียว
    const groups = new Map<string, MyScoreTargetOptionModel>();
    for (const m of memberships) {
      if (groups.has(m.group_id)) continue;
      groups.set(m.group_id, {
        entity_id: m.group_id,
        type: 'group',
        name: m.groups.name,
        code: m.courses.course_code,
      });
    }
    const targets: MyScoreTargetOptionModel[] = [
      ...(student
        ? [
            {
              entity_id: student.id,
              type: 'student',
              name: student.name,
              code: student.student_code,
            },
          ]
        : []),
      ...groups.values(),
    ];

    const where = myTargetWhere(student?.id ?? null, memberships);
    const rows = where
      ? await this.prisma.assignment_targets.findMany({
          where,
          select: myTargetSelect,
          orderBy: { assignments: { due_at: 'desc' } },
        })
      : [];

    const now = nowLocal();
    return ServiceResponse.ok(
      { targets, items: rows.map((row) => toMyScoreItem(row, now)) },
      'My scores retrieved successfully',
    );
  }
}
