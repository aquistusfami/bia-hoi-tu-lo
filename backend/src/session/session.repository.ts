import { Injectable } from '@nestjs/common';
import type { SessionStatus } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

const sessionWithTablesInclude = {
  tables: {
    where: { detachedAt: null },
    include: { table: { select: { id: true, code: true, areaId: true } } },
  },
} as const;

/** BR-E02: phiên có thêm món thì lần kiểm đồ trước không còn đúng. */
export const NOT_CHECKED = { itemsCheckedAt: null, itemsCheckedById: null } as const;

// Chỉ repository này chạm bảng service_session và session_table.
@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(sessionId: number, tx?: DbTx) {
    return this.prisma.client(tx).serviceSession.findUnique({
      where: { id: sessionId },
      include: sessionWithTablesInclude,
    });
  }

  async findByIdForUpdate(sessionId: number, tx: DbTx) {
    await tx.$queryRaw<{ id: number }[]>`SELECT id FROM service_session WHERE id = ${sessionId} FOR UPDATE`;
    return this.findById(sessionId, tx);
  }

  // BR-B01 & BR-E05: khi gửi order thành công, tăng lineVersion và đưa Chờ thanh toán / Đã thanh toán về Đang phục vụ.
  applyOrderSentUpdate(sessionId: number, returnToServing: boolean, tx: DbTx) {
    return tx.serviceSession.update({
      where: { id: sessionId },
      data: {
        lineVersion: { increment: 1 },
        ...(returnToServing ? { status: 'SERVING' satisfies SessionStatus } : {}),
        ...NOT_CHECKED,
      },
      include: sessionWithTablesInclude,
    });
  }

  bumpLineVersion(sessionId: number, tx: DbTx) {
    return tx.serviceSession.update({
      where: { id: sessionId },
      data: { lineVersion: { increment: 1 } },
    });
  }

  // BR-E02: nhân viên xác nhận đã kiểm đồ xong.
  markItemsChecked(sessionId: number, staffId: number, at: Date, tx: DbTx) {
    return tx.serviceSession.update({
      where: { id: sessionId },
      data: { itemsCheckedAt: at, itemsCheckedById: staffId },
    });
  }

  clearItemsChecked(sessionId: number, tx: DbTx) {
    return tx.serviceSession.update({ where: { id: sessionId }, data: NOT_CHECKED });
  }

  // BR-E05: gọi khi đã khóa hàng phiên; trả số lần in tính cả lần này.
  async countPrebillPrint(sessionId: number, tx: DbTx): Promise<number> {
    const { prebillPrintCount } = await tx.serviceSession.update({
      where: { id: sessionId },
      data: { prebillPrintCount: { increment: 1 } },
      select: { prebillPrintCount: true },
    });
    return prebillPrintCount;
  }

  markPaid(sessionId: number, tx: DbTx) {
    return tx.serviceSession.update({
      where: { id: sessionId },
      data: { status: 'PAID' satisfies SessionStatus },
    });
  }

  markAwaitingPayment(sessionId: number, tx: DbTx) {
    return tx.serviceSession.update({
      where: { id: sessionId },
      data: { status: 'AWAITING_PAYMENT' satisfies SessionStatus },
    });
  }

  // UC-E01, UC-E02 bước 1: phiên thu ngân chọn để thanh toán.
  findForCheckout() {
    return this.prisma.serviceSession.findMany({
      where: { status: { in: ['SERVING', 'AWAITING_PAYMENT'] } },
      orderBy: { openedAt: 'asc' },
      include: {
        ...sessionWithTablesInclude,
        itemsCheckedBy: { select: { fullName: true } },
        orders: { select: { lines: { select: { status: true, qtyServed: true, qtyReturned: true, qtyWaived: true, unitPrice: true, bottlesReturned: true, saleUnit: { select: { refundPerBottle: true } } } } } },
      },
    });
  }

  // BR-E01: dòng đã gửi nhưng chưa phục vụ đủ.
  findUnservedLines(sessionId: number, tx: DbTx) {
    return tx.orderLine.findMany({
      where: {
        order: { sessionId, sentAt: { not: null } },
        status: { in: ['SENT', 'IN_PROGRESS', 'READY'] },
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        status: true,
        qtyOrdered: true,
        qtyCancelled: true,
        qtyServed: true,
        saleUnit: { select: { name: true, menuItem: { select: { name: true } } } },
      },
    });
  }

  findOpenForBilling(sessionId: number, tx: DbTx) {
    return tx.serviceSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        status: true,
        lineVersion: true,
        assignedStaffId: true,
        orders: {
          where: { sentAt: { not: null } },
          orderBy: { id: 'asc' },
          select: {
            lines: {
              orderBy: { id: 'asc' },
              select: {
                id: true,
                saleUnitId: true,
                unitPrice: true,
                status: true,
                qtyOrdered: true,
                qtyPrepared: true,
                qtyServed: true,
                qtyCancelled: true,
                qtyReturned: true,
                qtyWaived: true,
                bottlesReturned: true,
              },
            },
          },
        },
      },
    });
  }

  async verifyQrToken(qrToken: string, tx?: DbTx): Promise<boolean> {
    const session = await this.prisma.client(tx).serviceSession.findFirst({
      where: { qrToken, status: { not: 'CLOSED' } },
      select: { id: true },
    });
    return session != null;
  }

  findQrTracking(qrToken: string, tx?: DbTx) {
    return this.prisma.client(tx).serviceSession.findFirst({
      where: { qrToken, status: { not: 'CLOSED' } },
      select: {
        tables: {
          where: { detachedAt: null },
          select: { table: { select: { code: true, area: { select: { name: true } } } } },
        },
        orders: {
          where: { sentAt: { not: null } },
          orderBy: { sentAt: 'asc' },
          select: {
            lines: {
              where: { status: { not: 'NOT_SENT' } },
              orderBy: { id: 'asc' },
              select: {
                id: true,
                status: true,
                qtyOrdered: true,
                qtyCancelled: true,
                saleUnit: {
                  select: { name: true, menuItem: { select: { name: true } } },
                },
              },
            },
          },
        },
      },
    });
  }

  findOpenByStaffAndAreas(staffId: number, areaIds: number[], tx?: DbTx) {
    return this.prisma.client(tx).serviceSession.findMany({
      where: {
        assignedStaffId: staffId,
        status: { not: 'CLOSED' },
        ...(areaIds.length > 0
          ? { tables: { some: { detachedAt: null, table: { areaId: { in: areaIds } } } } }
          : {}),
      },
      include: {
        tables: {
          where: { detachedAt: null },
          include: { table: { select: { id: true, code: true, areaId: true } } },
        },
        orders: {
          where: { sentAt: { not: null } },
          include: {
            lines: {
              where: { status: { in: ['SENT', 'IN_PROGRESS', 'READY'] } },
              include: {
                saleUnit: { include: { menuItem: { select: { id: true, name: true, station: true } } } },
              },
            },
          },
        },
      },
    });
  }

  async transferAssignedStaff(areaIds: number[], toStaffId: number, tx?: DbTx): Promise<number> {
    const client = this.prisma.client(tx);
    const result = await client.serviceSession.updateMany({
      where: {
        status: { not: 'CLOSED' },
        ...(areaIds.length > 0
          ? { tables: { some: { detachedAt: null, table: { areaId: { in: areaIds } } } } }
          : {}),
      },
      data: { assignedStaffId: toStaffId },
    });
    return result.count;
  }
}
