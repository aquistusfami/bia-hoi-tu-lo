import { Injectable } from '@nestjs/common';
import type { TableStatus } from '../generated/prisma/client.js';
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

// Bảng area, dining_table thuộc module catalog (docs/05-co-so-du-lieu.md).
@Injectable()
export class TableRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Khu vực kèm bàn, sắp theo khu vực rồi mã bàn (UC-A04 bước 1). */
  listAreasWithTables(tx: DbTx = this.prisma): Promise<FloorPlanArea[]> {
    return tx.area.findMany({
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        tables: {
          orderBy: { code: 'asc' },
          select: { id: true, code: true, capacity: true, status: true },
        },
      },
    });
  }
}
