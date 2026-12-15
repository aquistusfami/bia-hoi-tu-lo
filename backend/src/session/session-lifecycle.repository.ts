import { Injectable } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import type { SessionStatus } from '../generated/prisma/client.js';

export interface OpenedSession {
  id: number;
  guestCount: number;
  status: SessionStatus;
  openedAt: Date;
  qrToken: string;
  tableIds: number[];
}

// Ghi phiên phục vụ và liên kết phiên–bàn cho vòng đời phiên (UC-A04). Bảng service_session, session_table thuộc module session.
@Injectable()
export class SessionLifecycleRepository {
  /** Tạo phiên Đang phục vụ gắn với các bàn; chỉ mục duy nhất session_table_open_table_key chặn một bàn thuộc hai phiên mở (BR-D09). */
  async create(
    data: { guestCount: number; assignedStaffId: number; qrToken: string; reservationId?: number },
    tableIds: number[],
    tx: DbTx,
  ): Promise<OpenedSession> {
    const { reservationId, ...fields } = data;
    const session = await tx.serviceSession.create({
      data: {
        guestCount: fields.guestCount,
        qrToken: fields.qrToken,
        assignedStaff: { connect: { id: fields.assignedStaffId } },
        // BR-A09: phiên phát sinh từ lượt đặt thì gắn với lượt đặt đó.
        ...(reservationId ? { reservation: { connect: { id: reservationId } } } : {}),
        tables: { create: tableIds.map((tableId) => ({ tableId })) },
      },
      select: {
        id: true,
        guestCount: true,
        status: true,
        openedAt: true,
        qrToken: true,
        tables: { select: { tableId: true }, orderBy: { tableId: 'asc' } },
      },
    });
    return {
      id: session.id,
      guestCount: session.guestCount,
      status: session.status,
      openedAt: session.openedAt,
      qrToken: session.qrToken,
      tableIds: session.tables.map((t) => t.tableId),
    };
  }
}
