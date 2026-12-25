import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { ReturnChange } from './line-quantities.js';

// Đọc, ghi bảng return_request (UC-E01 bước 5–7, BR-C08) và số đã trả của order_line.
// Khóa dòng món dùng OrderRepository.findLineWithOrderForUpdate (TV3), tăng lineVersion dùng SessionRepository.bumpLineVersion.

const requestedBy = { select: { id: true, fullName: true } } as const;

const unitSelect = {
  select: {
    name: true,
    returnable: true,
    bottlesPerUnit: true,
    refundPerBottle: true,
    menuItem: { select: { name: true } },
  },
} as const;

const pendingInclude = {
  requestedBy,
  orderLine: {
    select: {
      id: true,
      saleUnit: unitSelect,
      order: {
        select: {
          sessionId: true,
          session: {
            select: {
              tables: {
                where: { detachedAt: null },
                select: { table: { select: { code: true } } },
              },
            },
          },
        },
      },
    },
  },
} as const;

@Injectable()
export class ReturnRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Dòng đã phục vụ của phiên kèm đơn vị bán và yêu cầu đang chờ (bước 4); lọc P07 ở service. */
  findServedLines(sessionId: number, tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findMany({
      where: { order: { sessionId }, qtyServed: { gt: 0 } },
      include: {
        order: { select: { sentAt: true } },
        saleUnit: unitSelect,
        returnRequests: {
          where: { status: 'PENDING' },
          include: { requestedBy },
        },
      },
      orderBy: [{ orderId: 'asc' }, { id: 'asc' }],
    });
  }

  findPendingForLine(orderLineId: number, tx: DbTx) {
    return tx.returnRequest.findFirst({
      where: { orderLineId, status: 'PENDING' },
    });
  }

  create(
    data: { orderLineId: number; quantity: number; requestedById: number },
    tx: DbTx,
  ) {
    return tx.returnRequest.create({ data });
  }

  findById(id: number, tx?: DbTx) {
    return this.prisma.client(tx).returnRequest.findUnique({ where: { id } });
  }

  /** Khóa yêu cầu đến hết giao dịch; gọi sau khi đã khóa dòng món (thứ tự khóa dòng → yêu cầu). */
  async findByIdForUpdate(id: number, tx: DbTx) {
    await tx.$queryRaw`SELECT id FROM return_request WHERE id = ${id} FOR UPDATE`;
    return tx.returnRequest.findUnique({ where: { id } });
  }

  /** Yêu cầu chờ quầy bia, cũ nhất trước (màn quầy bia). */
  findPending(tx?: DbTx) {
    return this.prisma.client(tx).returnRequest.findMany({
      where: { status: 'PENDING' },
      include: pendingInclude,
      orderBy: { id: 'asc' },
    });
  }

  countPendingForSession(sessionId: number, tx?: DbTx) {
    return this.prisma.client(tx).returnRequest.count({
      where: { status: 'PENDING', orderLine: { order: { sessionId } } },
    });
  }

  /** Chuyển trạng thái chỉ khi còn PENDING; 0 dòng = đã có người xử lý trước. CHECK return_request_status_check chặn lần cuối. */
  async resolve(
    id: number,
    data:
      | {
          status: 'CONFIRMED';
          confirmedQty: number;
          confirmedById: number;
          resolvedAt: Date;
        }
      | { status: 'WITHDRAWN'; resolvedAt: Date },
    tx: DbTx,
  ): Promise<number> {
    const { count } = await tx.returnRequest.updateMany({
      where: { id, status: 'PENDING' },
      data,
    });
    return count;
  }

  /**
   * Ghi số đã trả của dòng món (BR-C08), khóa lạc quan theo version như ServiceLineRepository.updateQuantities.
   * CHECK order_line_qty_check (qty_returned + qty_waived ≤ qty_served), order_line_bottles_returned_check chặn lần cuối.
   */
  async updateLineReturned(
    lineId: number,
    expectedVersion: number,
    change: ReturnChange,
    tx: DbTx,
  ): Promise<number> {
    const { count } = await tx.orderLine.updateMany({
      where: { id: lineId, version: expectedVersion },
      data: { ...change, version: { increment: 1 } },
    });
    return count;
  }
}
