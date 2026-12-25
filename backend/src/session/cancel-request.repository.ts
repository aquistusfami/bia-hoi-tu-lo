import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type {
  CancelRequestStatus,
  Prisma,
  PrepStation,
} from '../generated/prisma/client.js';

// Đọc, ghi bảng cancel_request (UC-C02, docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.1, 5.3).
// Bảng thuộc module session; chỉ repository này chạm cancel_request.

/** Yêu cầu chưa xử lý xong: biên bản bàn giao đếm hai trạng thái này (BR-F05). */
export const OPEN_CANCEL: CancelRequestStatus[] = [
  'PENDING',
  'AWAITING_APPROVAL',
];

const cancelInclude = {
  requestedBy: { select: { id: true, fullName: true } },
  orderLine: {
    select: {
      id: true,
      status: true,
      qtyOrdered: true,
      qtyCancelled: true,
      qtyPrepared: true,
      note: true,
      saleUnit: {
        select: {
          name: true,
          menuItem: { select: { name: true, station: true } },
        },
      },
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
} as const satisfies Prisma.CancelRequestInclude;

export type CancelRequestRow = Prisma.CancelRequestGetPayload<{
  include: typeof cancelInclude;
}>;

/** Trường đổi được khi chuyển trạng thái (mục 5.3). */
export interface CancelRequestUpdate {
  status: CancelRequestStatus;
  stoppableQty?: number;
  confirmedById?: number;
  approvedById?: number;
  resolvedAt?: Date;
}

@Injectable()
export class CancelRequestRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    data: {
      orderLineId: number;
      quantity: number;
      reason: string;
      status: CancelRequestStatus;
      requestedById: number;
      createdAt: Date;
    },
    tx: DbTx,
  ): Promise<CancelRequestRow> {
    return tx.cancelRequest.create({ data, include: cancelInclude });
  }

  findById(id: number, tx?: DbTx): Promise<CancelRequestRow | null> {
    return this.prisma
      .client(tx)
      .cancelRequest.findUnique({ where: { id }, include: cancelInclude });
  }

  /** Khóa hàng yêu cầu đến hết giao dịch rồi đọc lại. Gọi sau khi đã khóa dòng món (thứ tự dòng món → yêu cầu). */
  async findByIdForUpdate(
    id: number,
    tx: DbTx,
  ): Promise<CancelRequestRow | null> {
    await tx.$queryRaw`SELECT id FROM cancel_request WHERE id = ${id} FOR UPDATE`;
    return this.findById(id, tx);
  }

  /** Số yêu cầu đang mở của dòng món: mỗi lần gửi chỉ khi dòng chưa có yêu cầu nào đang mở. */
  /** Yêu cầu bếp/quầy chưa trả lời của dòng món. */
  countUnansweredForLine(orderLineId: number, tx: DbTx): Promise<number> {
    return tx.cancelRequest.count({
      where: { orderLineId, status: 'PENDING', stoppableQty: null },
    });
  }

  countOpenForLine(orderLineId: number, tx: DbTx): Promise<number> {
    return tx.cancelRequest.count({
      where: { orderLineId, status: { in: OPEN_CANCEL } },
    });
  }

  /**
   * Chuyển trạng thái khi yêu cầu còn ở `from` (khóa lạc quan theo trạng thái).
   * Trả về số hàng đã cập nhật: 0 khi trạng thái đã đổi.
   */
  async updateIfStatus(
    id: number,
    from: CancelRequestStatus,
    data: CancelRequestUpdate,
    tx: DbTx,
  ): Promise<number> {
    const { count } = await tx.cancelRequest.updateMany({
      where: { id, status: from },
      data,
    });
    return count;
  }

  /** Yêu cầu của một phiên, mới nhất trước (GET /sessions/{id}/cancel-requests). */
  findBySession(sessionId: number): Promise<CancelRequestRow[]> {
    return this.prisma.cancelRequest.findMany({
      where: { orderLine: { order: { sessionId } } },
      include: cancelInclude,
      orderBy: { id: 'desc' },
    });
  }

  /** Yêu cầu chờ bếp/quầy trả lời: Chờ xác nhận, chưa ghi số dừng được, món thuộc trạm (bước 4). */
  findPendingForStation(station: PrepStation): Promise<CancelRequestRow[]> {
    return this.prisma.cancelRequest.findMany({
      where: {
        status: 'PENDING',
        stoppableQty: null,
        orderLine: { saleUnit: { menuItem: { station } } },
      },
      include: cancelInclude,
      orderBy: { id: 'asc' },
    });
  }
}
