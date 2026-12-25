import { Injectable } from '@nestjs/common';
import { Prisma, type TableStatus } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

export interface FloorPlanTable {
  id: number;
  code: string;
  capacity: number;
  status: TableStatus;
}

export interface FloorPlanArea {
  id: number;
  name: string;
  tables: FloorPlanTable[];
}

export interface LockedTable {
  id: number;
  code: string;
  capacity: number;
  status: TableStatus;
}

// Bảng area, dining_table thuộc module catalog (docs/05-co-so-du-lieu.md).
@Injectable()
export class TableRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Khu vực kèm bàn, sắp theo khu vực rồi số bàn: 2 đứng trước 10 (UC-A04 bước 1). */
  async listAreasWithTables(tx: DbTx = this.prisma): Promise<FloorPlanArea[]> {
    const areas = await tx.area.findMany({
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        tables: {
          select: { id: true, code: true, capacity: true, status: true },
        },
      },
    });
    for (const area of areas) area.tables.sort((a, b) => a.code.localeCompare(b.code, 'vi', { numeric: true }));
    return areas;
  }

  /** Khu vực theo id, mọi khu vực khi không truyền id (module Ca dùng khi nhận khu vực, UC-F01). */
  listAreas(ids?: number[], tx: DbTx = this.prisma): Promise<{ id: number; name: string }[]> {
    return tx.area.findMany({ where: ids ? { id: { in: ids } } : undefined, orderBy: { id: 'asc' }, select: { id: true, name: true } });
  }

  /** Khóa khu vực theo id tăng dần để hai người không nhận cùng khu vực một lúc. Trả số khu vực tồn tại. */
  async lockAreas(ids: number[], tx: DbTx): Promise<number> {
    if (!ids.length) return 0;
    const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM area WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
    return rows.length;
  }

  /** Khóa hàng các bàn (FOR UPDATE) theo thứ tự id để hai giao dịch không khóa chéo nhau (BR-D09). */
  lockByIds(ids: number[], tx: DbTx): Promise<LockedTable[]> {
    return tx.$queryRaw<LockedTable[]>`
      SELECT id, code, capacity, status::text AS status
      FROM dining_table
      WHERE id IN (${Prisma.join(ids)})
      ORDER BY id
      FOR UPDATE`;
  }

  async setStatus(ids: number[], status: TableStatus, tx: DbTx): Promise<void> {
    await tx.table.updateMany({ where: { id: { in: ids } }, data: { status } });
  }
}
