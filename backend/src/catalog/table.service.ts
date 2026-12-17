import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { TableStatus } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { canTransition, statusLabel } from './table-state.js';
import { type FloorPlanArea, TableRepository } from './table.repository.js';

// Danh mục khu vực, bàn (UC-G03 phần TV2) và sơ đồ bàn (UC-A04).
@Injectable()
export class TableService {
  constructor(
    private readonly tables: TableRepository,
    private readonly prisma: PrismaService,
  ) {}

  /** UC-A04 bước 1: các bàn theo khu vực kèm trạng thái. */
  floorPlan(): Promise<FloorPlanArea[]> {
    return this.tables.listAreasWithTables();
  }

  /** UC-A01: khóa hàng các bàn khi đặt để hai người không đặt trùng, kèm sức chứa cho BR-A02. */
  lockForBooking(tableIds: number[], tx: DbTx) {
    return this.tables.lockByIds([...new Set(tableIds)], tx);
  }

  /** Khu vực (id, tên) cho module Ca, UC-F01. */
  areas(ids?: number[], tx?: DbTx): Promise<{ id: number; name: string }[]> {
    return this.tables.listAreas(ids, tx);
  }

  /** Khóa khu vực trong giao dịch nhận ca, UC-F01. Trả số khu vực tồn tại. */
  lockAreas(ids: number[], tx: DbTx): Promise<number> {
    return this.tables.lockAreas(ids, tx);
  }

  /** Bàn sang Có khách: mở phiên, bàn đích khi chuyển hoặc ghép (BR-A10, BR-D01, BR-D03). Trả mã các bàn theo thứ tự id. */
  occupy(tableIds: number[], tx?: DbTx): Promise<string[]> {
    return this.transition(tableIds, 'OCCUPIED', tx);
  }

  /** Bàn sang Chờ dọn: kết thúc phiên, bàn nguồn khi chuyển (BR-D01, BR-E14). Trả mã các bàn theo thứ tự id. */
  release(tableIds: number[], tx?: DbTx): Promise<string[]> {
    return this.transition(tableIds, 'NEEDS_CLEANING', tx);
  }

  /** Bàn về Trống sau khi nhân viên xác nhận đã dọn (BR-F10). Trả mã các bàn theo thứ tự id. */
  markCleaned(tableIds: number[], tx?: DbTx): Promise<string[]> {
    return this.transition(tableIds, 'AVAILABLE', tx);
  }

  // Khóa hàng, kiểm vòng đời rồi ghi trạng thái mới; hoặc đổi hết hoặc không đổi bàn nào.
  // Có tx thì dùng giao dịch của nơi gọi, không tự mở giao dịch mới.
  private async transition(tableIds: number[], to: TableStatus, tx?: DbTx): Promise<string[]> {
    if (!tx) return this.prisma.$transaction((t) => this.transition(tableIds, to, t));
    const ids = [...new Set(tableIds)];
    if (ids.length === 0) return [];

    const rows = await this.tables.lockByIds(ids, tx);
    if (rows.length !== ids.length) throw new NotFoundException('Có bàn không tồn tại');
    for (const t of rows) {
      if (!canTransition(t.status, to)) {
        throw new ConflictException(
          `Bàn ${t.code} đang ${statusLabel[t.status]}, không thể chuyển sang ${statusLabel[to]}`,
        );
      }
    }
    await this.tables.setStatus(ids, to, tx);
    return rows.map((t) => t.code);
  }
}
