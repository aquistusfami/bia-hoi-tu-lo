import { Injectable } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';

// Chuyển liên kết phiên–bàn (UC-D01). Bảng session_table thuộc module session.
@Injectable()
export class SessionTransferRepository {
  /** Bàn có đang gắn với phiên không (chưa tháo). */
  async hasOpenTable(sessionId: number, tableId: number, tx: DbTx): Promise<boolean> {
    const link = await tx.sessionTable.findFirst({
      where: { sessionId, tableId, detachedAt: null },
      select: { id: true },
    });
    return link !== null;
  }

  async openCodes(sessionId: number, tx: DbTx): Promise<string[]> {
    const rows = await tx.sessionTable.findMany({
      where: { sessionId, detachedAt: null },
      select: { table: { select: { code: true } } },
      orderBy: { tableId: 'asc' },
    });
    return rows.map((r) => r.table.code);
  }

  /** Tháo bàn nguồn khỏi phiên rồi gắn bàn đích; order, dòng món và mã QR của phiên không đổi (BR-D02, BR-B12). */
  async moveTable(sessionId: number, fromTableId: number, toTableId: number, at: Date, tx: DbTx): Promise<void> {
    await tx.sessionTable.updateMany({
      where: { sessionId, tableId: fromTableId, detachedAt: null },
      data: { detachedAt: at },
    });
    await tx.sessionTable.create({ data: { sessionId, tableId: toTableId, attachedAt: at } });
  }
}
