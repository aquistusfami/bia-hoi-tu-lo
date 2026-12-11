import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { OrderLine, OrderLineStatus } from '../generated/prisma/client.js';
import { type LineChange, qtyServable } from './line-quantities.js';
import type { OrderRepository } from './order.repository.js';

// Đọc, ghi số lượng dòng món cho UC-C01, UC-C02 (docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.3, 4.1).
// Bảng order_line, customer_order, service_session thuộc module session.

/** Dòng món kèm tên món, đơn vị bán để màn phục vụ hiển thị. */
export type ServeLine = OrderLine & {
  saleUnit: { name: string; menuItem: { name: string } };
};

/**
 * Dòng món đã khóa (UC-C01 bước 13, UC-C02), kèm order, phiên, bàn và món:
 * kết quả của OrderRepository.findLineWithOrderForUpdate (TV3).
 */
export type LockedLine = NonNullable<
  Awaited<ReturnType<OrderRepository['findLineWithOrder']>>
>;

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
   * Ghi số đã hủy, số được miễn và trạng thái (UC-C02, BR-C07: không xóa dòng), khóa lạc quan theo version.
   * Trả về số dòng đã cập nhật: 0 khi version khác → CancelRequestService ném 409 LINE_CHANGED.
   * CHECK order_line_qty_check chặn lần cuối (đã phục vụ + đã hủy ≤ đã gọi, đã trả + đã miễn ≤ đã phục vụ).
   */
  async updateCounts(
    lineId: number,
    expectedVersion: number,
    data: {
      qtyCancelled?: number;
      qtyWaived?: number;
      status?: OrderLineStatus;
      readyAt?: Date;
    },
    tx: DbTx,
  ): Promise<number> {
    const { count } = await tx.orderLine.updateMany({
      where: { id: lineId, version: expectedVersion },
      data: { ...data, version: { increment: 1 } },
    });
    return count;
  }
}
