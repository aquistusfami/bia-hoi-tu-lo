import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { Prisma, type SessionStatus } from '../generated/prisma/client.js';
import type { LockedSession } from './session-closing.repository.js';
import { NOT_CHECKED } from './session.repository.js';

export interface OpenTable {
  tableId: number;
  code: string;
}

// Ghép thêm bàn (UC-D02) và gộp phiên (UC-D02 A1). Bảng service_session, session_table, order thuộc module session.
@Injectable()
export class SessionGroupRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Khóa các hàng phiên theo thứ tự id để hai lần gộp ngược chiều không chạy chồng nhau. */
  lockByIds(ids: number[], tx: DbTx): Promise<LockedSession[]> {
    return tx.$queryRaw<LockedSession[]>`
      SELECT id, status::text AS status FROM service_session
      WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  }

  /** Các bàn đang gắn với phiên (chưa tháo), kèm mã bàn. */
  async openTables(sessionId: number, tx: DbTx): Promise<OpenTable[]> {
    const rows = await tx.sessionTable.findMany({
      where: { sessionId, detachedAt: null },
      select: { tableId: true, table: { select: { code: true } } },
      orderBy: { tableId: 'asc' },
    });
    return rows.map((r) => ({ tableId: r.tableId, code: r.table.code }));
  }

  /** Gắn thêm bàn vào phiên; chỉ mục BR-D09 là lớp chặn cuối khi hai nhân viên cùng ghép một bàn. */
  async attach(sessionId: number, tableIds: number[], at: Date, tx: DbTx): Promise<void> {
    await tx.sessionTable.createMany({
      data: tableIds.map((tableId) => ({ sessionId, tableId, attachedAt: at })),
    });
  }

  findSession(sessionId: number, tx: DbTx = this.prisma): Promise<{ id: number; status: SessionStatus } | null> {
    return tx.serviceSession.findUnique({
      where: { id: sessionId },
      select: { id: true, status: true },
    });
  }

  orderCount(sessionId: number, tx: DbTx = this.prisma): Promise<number> {
    return tx.order.count({ where: { sessionId } });
  }

  /** Chuyển mọi order của phiên bị gộp sang phiên còn lại (BR-D05). */
  async moveOrders(fromSessionId: number, intoSessionId: number, tx: DbTx): Promise<number> {
    const { count } = await tx.order.updateMany({
      where: { sessionId: fromSessionId },
      data: { sessionId: intoSessionId },
    });
    return count;
  }

  /** Tháo liên kết cũ (giữ lịch sử) rồi gắn bàn sang phiên còn lại (BR-D05, BR-D09). */
  async moveTableLinks(
    fromSessionId: number,
    intoSessionId: number,
    tableIds: number[],
    at: Date,
    tx: DbTx,
  ): Promise<void> {
    await tx.sessionTable.updateMany({
      where: { sessionId: fromSessionId, tableId: { in: tableIds }, detachedAt: null },
      data: { detachedAt: at },
    });
    if (tableIds.length) {
      await tx.sessionTable.createMany({
        data: tableIds.map((tableId) => ({ sessionId: intoSessionId, tableId, attachedAt: at })),
      });
    }
  }

  /** Đóng phiên bị gộp với lý do "đã gộp", trả về số khách của phiên đó; bàn đã chuyển trước đó (BR-D05). */
  async closeMerged(sessionId: number, at: Date, tx: DbTx): Promise<number> {
    const { guestCount } = await tx.serviceSession.update({
      where: { id: sessionId },
      data: { status: 'CLOSED', closeReason: 'MERGED', closedAt: at },
      select: { guestCount: true },
    });
    return guestCount;
  }

  /** Cộng khách của phiên bị gộp vào phiên còn lại, trả về số khách mới (BR-D05). */
  async addGuests(sessionId: number, guests: number, tx: DbTx): Promise<number> {
    const { guestCount } = await tx.serviceSession.update({
      where: { id: sessionId },
      data: { guestCount: { increment: guests } },
      select: { guestCount: true },
    });
    return guestCount;
  }

  /** Phiên còn lại có thêm món: tạm tính cũ hết hiệu lực (BR-E05), phải kiểm đồ lại (BR-E02). */
  async bumpLineVersion(sessionId: number, tx: DbTx): Promise<void> {
    await tx.serviceSession.update({
      where: { id: sessionId },
      data: { lineVersion: { increment: 1 }, ...NOT_CHECKED },
    });
  }

  async setStatus(sessionId: number, status: SessionStatus, tx: DbTx): Promise<void> {
    await tx.serviceSession.update({ where: { id: sessionId }, data: { status } });
  }
}
