import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

// Ca đang giữ khu vực: ca Mở, hoặc ca Đã bàn giao mà biên bản chưa ai nhận (UC-F01 bước 3).
const holdingShift: Prisma.ShiftWhereInput = {
  OR: [{ status: 'OPEN' }, { status: 'HANDED_OVER', handoverFrom: { is: { confirmedAt: null } } }],
};

export interface AreaHolder {
  status: 'OPEN' | 'HANDED_OVER';
  staffName: string;
  handoverId: number | null;
  intendedReceiverId: number | null;
}

export interface AreaState {
  id: number;
  name: string;
  holder: AreaHolder | null;
}

// Chỉ repository này đọc/ghi bảng shift, shift_area, handover.
@Injectable()
export class ShiftRepository {
  constructor(private readonly prisma: PrismaService) {}

  findOpenByStaff(staffId: number, db: DbTx = this.prisma) {
    return db.shift.findFirst({ where: { staffId, status: 'OPEN' }, include: { areas: true } });
  }

  // UC-F01 A2: ca của quản ca có supervisor là chính mình; lấy ca nhận sớm nhất.
  findOpenSupervisorShift() {
    return this.prisma.shift.findFirst({
      where: { status: 'OPEN', supervisorId: { equals: this.prisma.shift.fields.staffId } },
      orderBy: { startedAt: 'asc' },
    });
  }

  // shortcut: đọc tên khu vực (catalog) và tên nhân viên (auth) qua quan hệ, chỉ đọc; chuyển sang CatalogService khi module catalog có.
  async listAreas(areaIds?: number[], db: DbTx = this.prisma): Promise<AreaState[]> {
    const areas = await db.area.findMany({
      where: areaIds ? { id: { in: areaIds } } : undefined,
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        shifts: {
          where: { shift: holdingShift },
          select: {
            shift: {
              select: {
                status: true,
                staff: { select: { fullName: true } },
                handoverFrom: { select: { id: true, intendedReceiverId: true } },
              },
            },
          },
        },
      },
    });
    return areas.map(({ id, name, shifts: [held] }) => ({
      id,
      name,
      holder: held
        ? {
            status: held.shift.status as AreaHolder['status'],
            staffName: held.shift.staff.fullName,
            handoverId: held.shift.handoverFrom?.id ?? null,
            intendedReceiverId: held.shift.handoverFrom?.intendedReceiverId ?? null,
          }
        : null,
    }));
  }

  // Khóa các khu vực theo id tăng dần để hai người không nhận cùng khu vực một lúc. Trả số khu vực tồn tại.
  async lockAreas(areaIds: number[], tx: DbTx): Promise<number> {
    if (!areaIds.length) return 0;
    const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM area WHERE id IN (${Prisma.join(areaIds)}) ORDER BY id FOR UPDATE`;
    return rows.length;
  }

  create(data: { staffId: number; supervisorId: number; startedAt: Date; areaIds: number[] }, tx: DbTx) {
    return tx.shift.create({
      data: {
        staffId: data.staffId,
        supervisorId: data.supervisorId,
        startedAt: data.startedAt,
        areas: { create: data.areaIds.map((areaId) => ({ areaId, assignedAt: data.startedAt })) },
      },
      include: { areas: true },
    });
  }

  // BR-F05, UC-F02 4.1: chỉ một người nhận thắng; trả số biên bản ghi được.
  async confirmHandovers(handoverIds: number[], toShiftId: number, confirmedAt: Date, tx: DbTx): Promise<number> {
    if (!handoverIds.length) return 0;
    const { count } = await tx.handover.updateMany({
      where: { id: { in: handoverIds }, confirmedAt: null },
      data: { toShiftId, confirmedAt },
    });
    return count;
  }
}
