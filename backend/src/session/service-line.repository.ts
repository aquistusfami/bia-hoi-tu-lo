import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type {
  Order,
  OrderLine,
  SessionStatus,
} from '../generated/prisma/client.js';
import { type LineChange, qtyServable } from './line-quantities.js';

// Đọc, ghi dòng món cho UC-C01 (docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.3, 4.1).
// Bảng order_line, customer_order, service_session thuộc module session.

/** Dòng món kèm tên món, đơn vị bán để màn phục vụ hiển thị. */
export type ServeLine = OrderLine & {
  saleUnit: { name: string; menuItem: { name: string } };
};

/** Dòng món đã khóa, kèm order, phiên và tên món (UC-C01 bước 13). */
export type LockedLine = ServeLine & {
  order: Order & {
    session: { id: number; status: SessionStatus; qrToken: string };
  };
  sessionId: number;
};

const saleUnitNames = {
  select: { name: true, menuItem: { select: { name: true } } },
} as const;

@Injectable()
export class ServiceLineRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Dòng món của phiên còn qtyServable > 0 (UC-C01 bước 4–6, BR-C01), theo thứ tự gọi. */
  async findServeLines(
    sessionId: number,
    tx: DbTx = this.prisma,
  ): Promise<ServeLine[]> {
    const lines = await tx.orderLine.findMany({
      where: {
        order: { sessionId },
        status: { in: ['SENT', 'IN_PROGRESS', 'READY'] },
      },
      include: { saleUnit: saleUnitNames },
      orderBy: [{ orderId: 'asc' }, { id: 'asc' }],
    });
    return lines.filter((l) => qtyServable(l) > 0);
  }

  /**
   * Khóa hàng order_line (SELECT ... FOR UPDATE) đến hết giao dịch, trả về dòng kèm order, phiên và tên món, đơn vị bán.
   * null: không có dòng.
   * Hàm tạm, sẽ thay bằng OrderRepository.findLineWithOrderForUpdate khi PR nhóm B của TV3 merge.
   */
  async lockLine(lineId: number, tx: DbTx): Promise<LockedLine | null> {
    await tx.$queryRaw`SELECT id FROM order_line WHERE id = ${lineId} FOR UPDATE`;
    const line = await tx.orderLine.findUnique({
      where: { id: lineId },
      include: {
        saleUnit: saleUnitNames,
        order: {
          include: {
            session: { select: { id: true, status: true, qrToken: true } },
          },
        },
      },
    });
    return line ? { ...line, sessionId: line.order.sessionId } : null;
  }

  /**
   * Ghi số đã phục vụ và trạng thái (UC-C01 bước 15, BR-C01, BR-C02), khóa lạc quan theo version.
   * Trả về số dòng đã cập nhật: 0 khi version khác expectedVersion → ServeService ném 409 LINE_CHANGED (A5).
   * Tăng version để thiết bị khác đang xem dòng này cũng nhận 409.
   * CHECK order_line_qty_check chặn lần cuối nếu số sai.
   */
  async updateQuantities(
    lineId: number,
    expectedVersion: number,
    change: LineChange,
    tx: DbTx,
  ): Promise<number> {
    const { count } = await tx.orderLine.updateMany({
      where: { id: lineId, version: expectedVersion },
      data: {
        qtyServed: change.qtyServed,
        status: change.status,
        version: { increment: 1 },
      },
    });
    return count;
  }

  /**
   * Số tính tiền của phiên đổi → tạm tính cũ hết hiệu lực (BR-E05, #52).
   * Hàm tạm, sẽ thay bằng SessionRepository.bumpLineVersion khi PR nhóm B của TV3 merge.
   */
  async bumpLineVersion(sessionId: number, tx: DbTx): Promise<void> {
    await tx.serviceSession.update({
      where: { id: sessionId },
      data: { lineVersion: { increment: 1 } },
    });
  }
}
