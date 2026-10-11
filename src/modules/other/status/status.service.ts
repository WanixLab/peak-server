import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { ServiceResponse } from '../../../response';
import { StatusModel, StatusOptionModel } from './entity/status.model';
import { statusSelect } from './select/status.select';

// แคตตาล็อกสถานะของระบบ (ACTIVE / INACTIVE / …) อ่านอย่างเดียว
// สถานะถูกตั้งค่าผ่านฐานข้อมูลโดยตรง จึงไม่มี mutation และไม่ต้องบันทึก audit log
//
// Clients submit status_code; the backend resolves database foreign keys.
@Injectable()
export class StatusService {
  constructor(private readonly prisma: PrismaService) {}

  /** สถานะที่ active ทั้งหมด เรียงตาม code */
  async findAll(): Promise<ServiceResponse<StatusModel[]>> {
    const rows = await this.prisma.statuses.findMany({
      where: { is_active: true },
      select: statusSelect,
      orderBy: { code: 'asc' },
    });

    return ServiceResponse.ok(rows, 'Statuses retrieved successfully');
  }

  async findOptions(): Promise<ServiceResponse<StatusOptionModel[]>> {
    const rows = await this.prisma.statuses.findMany({
      where: { is_active: true },
      select: { code: true, name: true },
      orderBy: { code: 'asc' },
    });
    return ServiceResponse.ok(rows, 'Status options retrieved successfully');
  }

  async findOne(id: string): Promise<ServiceResponse<StatusModel>> {
    const row = await this.prisma.statuses.findUnique({
      where: { id },
      select: statusSelect,
    });
    if (!row) {
      throw new NotFoundException('Status not found');
    }

    return ServiceResponse.ok(row, 'Status retrieved successfully');
  }
}
