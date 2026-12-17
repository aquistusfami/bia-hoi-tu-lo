import { Injectable } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import type { SessionStatus } from '../generated/prisma/client.js';

export interface LockedSession {
  id: number;
  status: SessionStatus;
  qrToken: string;
}

// Đọc, ghi phiên khi kết thúc (UC-F04). Bảng service_session, session_table thuộc module session.
@Injectable()
export class SessionClosingRepository {
  /** Khóa hàng phiên (FOR UPDATE) để thanh toán, gọi thêm và kết thúc phiên không chạy chồng nhau. */
  async lockById(sessionId: number, tx: DbTx): Promise<LockedSession | null> {
    const rows = await tx.$queryRaw<LockedSession[]>`
      SELECT id, status::text AS status, qr_token AS "qrToken" FROM service_session WHERE id = ${sessionId} FOR UPDATE`;
    return rows[0] ?? null;
  }

  /** Các bàn đang gắn với phiên (chưa tháo). */
  async openTableIds(sessionId: number, tx: DbTx): Promise<number[]> {
    const rows = await tx.sessionTable.findMany({
      where: { sessionId, detachedAt: null },
      select: { tableId: true },
      orderBy: { tableId: 'asc' },
    });
    return rows.map((r) => r.tableId);
  }

  /** Phiên còn dòng món đã gửi bếp/quầy hoặc đã phục vụ (dòng nháp, đã hủy, đã trả không tính). */
  async hasChargeableLines(sessionId: number, tx: DbTx): Promise<boolean> {
    const n = await tx.orderLine.count({
      where: { order: { sessionId }, status: { in: ['SENT', 'IN_PROGRESS', 'READY', 'SERVED'] } },
    });
    return n > 0;
  }

  /** Đóng phiên và tháo mọi bàn khỏi phiên, nhả chỉ mục BR-D09 để bàn xếp được cho phiên mới. */
  async close(sessionId: number, closedAt: Date, tx: DbTx): Promise<void> {
    await tx.sessionTable.updateMany({ where: { sessionId, detachedAt: null }, data: { detachedAt: closedAt } });
    await tx.serviceSession.update({ where: { id: sessionId }, data: { status: 'CLOSED', closedAt } });
  }

  /** Đóng phiên vì khách bỏ về: ghi lý do và khoản thất thu, tháo mọi bàn khỏi phiên (BR-E16, BR-D09). */
  async closeWrittenOff(sessionId: number, writtenOffAmount: number, closedAt: Date, tx: DbTx): Promise<void> {
    await tx.sessionTable.updateMany({ where: { sessionId, detachedAt: null }, data: { detachedAt: closedAt } });
    await tx.serviceSession.update({
      where: { id: sessionId },
      data: { status: 'CLOSED', closedAt, closeReason: 'WRITTEN_OFF', writtenOffAmount },
    });
  }
}
