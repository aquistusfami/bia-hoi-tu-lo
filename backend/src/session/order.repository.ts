import { Injectable } from '@nestjs/common';
import type { OrderLineStatus } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { OPEN_CANCEL } from './cancel-request.repository.js';

const orderDetailsInclude = {
  createdBy: { select: { id: true, fullName: true } },
  sentBy: { select: { id: true, fullName: true } },
  lines: {
    orderBy: { id: 'asc' as const },
    include: {
      saleUnit: {
        include: {
          menuItem: {
            select: { id: true, name: true, station: true, soldOut: true, active: true },
          },
        },
      },
    },
  },
} as const;

const stationLineInclude = {
  order: {
    select: {
      id: true,
      sessionId: true,
      sentAt: true,
      sentBy: { select: { id: true, fullName: true } },
      prepTickets: { select: { id: true, station: true, printCount: true } },
      session: {
        select: {
          id: true,
          status: true,
          qrToken: true,
          assignedStaffId: true,
          tables: {
            where: { detachedAt: null },
            include: { table: { select: { id: true, code: true, areaId: true } } },
          },
        },
      },
    },
  },
  saleUnit: {
    include: {
      menuItem: { select: { id: true, name: true, station: true } },
    },
  },
} as const;

// Chỉ repository này chạm bảng customer_order và order_line.
@Injectable()
export class OrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByRequestKey(requestKey: string, tx?: DbTx) {
    return this.prisma.client(tx).order.findUnique({
      where: { requestKey },
      include: orderDetailsInclude,
    });
  }

  findById(orderId: number, tx?: DbTx) {
    return this.prisma.client(tx).order.findUnique({
      where: { id: orderId },
      include: orderDetailsInclude,
    });
  }

  findSessionOrders(sessionId: number, tx?: DbTx) {
    return this.prisma.client(tx).order.findMany({
      where: { sessionId },
      include: orderDetailsInclude,
      orderBy: { createdAt: 'asc' },
    });
  }

  findDraftOrder(sessionId: number, createdById: number, tx?: DbTx) {
    return this.prisma.client(tx).order.findFirst({
      where: { sessionId, createdById, sentAt: null },
      include: orderDetailsInclude,
      orderBy: { createdAt: 'desc' },
    });
  }

  createDraftOrder(sessionId: number, createdById: number, tx: DbTx) {
    return tx.order.create({
      data: { sessionId, createdById },
      include: orderDetailsInclude,
    });
  }

  addDraftLine(
    orderId: number,
    data: { saleUnitId: number; unitPrice: number; qtyOrdered: number; note?: string | null },
    tx: DbTx,
  ) {
    return tx.orderLine.create({
      data: {
        orderId,
        saleUnitId: data.saleUnitId,
        unitPrice: data.unitPrice,
        qtyOrdered: data.qtyOrdered,
        note: data.note ?? null,
        status: 'NOT_SENT',
      },
      include: orderDetailsInclude.lines.include,
    });
  }

  async findLineWithOrder(lineId: number, tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findUnique({
      where: { id: lineId },
      include: stationLineInclude,
    });
  }

  async findLineWithOrderForUpdate(lineId: number, tx: DbTx) {
    await tx.$queryRaw<{ id: number }[]>`SELECT id FROM order_line WHERE id = ${lineId} FOR UPDATE`;
    return this.findLineWithOrder(lineId, tx);
  }

  updateDraftLine(lineId: number, data: { qtyOrdered?: number; note?: string | null }, tx: DbTx) {
    return tx.orderLine.update({
      where: { id: lineId },
      data,
      include: orderDetailsInclude.lines.include,
    });
  }

  async deleteDraftLine(lineId: number, orderId: number, tx: DbTx): Promise<void> {
    await tx.orderLine.delete({ where: { id: lineId } });
    const remaining = await tx.orderLine.count({ where: { orderId } });
    if (remaining === 0) {
      await tx.order.delete({ where: { id: orderId } });
    }
  }

  async submitExistingDraft(
    orderId: number,
    sentById: number,
    sentAt: Date,
    requestKey: string,
    lines: { id: number; qtyOrdered: number; unitPrice: number }[],
    tx: DbTx,
  ) {
    for (const line of lines) {
      await tx.orderLine.update({
        where: { id: line.id },
        data: {
          status: 'SENT',
          qtySent: line.qtyOrdered,
          unitPrice: line.unitPrice,
        },
      });
    }
    return tx.order.update({
      where: { id: orderId },
      data: { sentById, sentAt, requestKey },
      include: orderDetailsInclude,
    });
  }

  createAndSubmitOrder(
    data: {
      sessionId: number;
      createdById: number;
      sentById: number;
      sentAt: Date;
      requestKey: string;
      lines: { saleUnitId: number; unitPrice: number; qtyOrdered: number; note?: string | null }[];
    },
    tx: DbTx,
  ) {
    return tx.order.create({
      data: {
        sessionId: data.sessionId,
        createdById: data.createdById,
        sentById: data.sentById,
        sentAt: data.sentAt,
        requestKey: data.requestKey,
        lines: {
          create: data.lines.map((l) => ({
            saleUnitId: l.saleUnitId,
            unitPrice: l.unitPrice,
            note: l.note ?? null,
            status: 'SENT',
            qtyOrdered: l.qtyOrdered,
            qtySent: l.qtyOrdered,
          })),
        },
      },
      include: orderDetailsInclude,
    });
  }

  findLinesByIds(lineIds: number[], tx?: DbTx) {
    if (lineIds.length === 0) return Promise.resolve([]);
    return this.prisma.client(tx).orderLine.findMany({
      where: { id: { in: lineIds } },
      include: stationLineInclude,
      orderBy: { id: 'asc' },
    });
  }

  findByStation(station: 'KITCHEN' | 'BAR', statuses: OrderLineStatus[], tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findMany({
      where: {
        status: { in: statuses },
        saleUnit: { menuItem: { station } },
        order: {
          sentAt: { not: null },
          session: { status: { not: 'CLOSED' } },
        },
      },
      include: stationLineInclude,
      // FIFO theo thời điểm gửi (BR-B08).
      orderBy: [{ order: { sentAt: 'asc' } }, { id: 'asc' }],
    });
  }

  findStationReadyLines(station: 'KITCHEN' | 'BAR') {
    return this.prisma.orderLine.findMany({
      where: {
        status: { in: ['IN_PROGRESS', 'READY'] },
        qtyPrepared: { gt: this.prisma.orderLine.fields.qtyServed },
        saleUnit: { menuItem: { station } },
        order: { session: { status: { not: 'CLOSED' } } },
        cancelRequests: { none: { status: { in: OPEN_CANCEL } } },
      },
      include: stationLineInclude,
      orderBy: [{ readyAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    });
  }

  updateStationStatus(
    lineId: number,
    data: { status: OrderLineStatus; qtyPrepared: number; readyAt?: Date | null },
    tx: DbTx,
  ) {
    return tx.orderLine.update({
      where: { id: lineId },
      data,
      include: stationLineInclude,
    });
  }

  findOverdueLines(cutoffDate: Date, tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findMany({
      where: {
        status: { in: ['SENT', 'IN_PROGRESS'] },
        order: {
          sentAt: { lte: cutoffDate },
          session: { status: { not: 'CLOSED' } },
        },
      },
      include: stationLineInclude,
      orderBy: { order: { sentAt: 'asc' } },
    });
  }

  // ownerId: kèm phiên người này phụ trách ở khu khác (BR-B09).
  findReadyLines(areaIds: number[] | undefined, ownerId?: number, tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findMany({
      where: {
        status: { in: ['IN_PROGRESS', 'READY'] },
        order: {
          session: {
            status: { not: 'CLOSED' },
            ...(areaIds && areaIds.length > 0
              ? {
                  OR: [
                    { tables: { some: { detachedAt: null, table: { areaId: { in: areaIds } } } } },
                    ...(ownerId ? [{ assignedStaffId: ownerId }] : []),
                  ],
                }
              : {}),
          },
        },
      },
      include: stationLineInclude,
      orderBy: [{ readyAt: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findSentNotStartedByMenuItem(menuItemId: number, tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findMany({
      where: {
        status: 'SENT',
        saleUnit: { menuItemId },
        order: { session: { status: { not: 'CLOSED' } } },
      },
      include: stationLineInclude,
      orderBy: [{ order: { sentAt: 'asc' } }, { id: 'asc' }],
    });
  }

  // BR-B05: dòng món đã gửi (còn hiệu lực tại bếp/quầy) nhưng chưa gắn phiếu do sự cố/mất sự kiện.
  findSubmittedLinesMissingPrepTicket(tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findMany({
      where: {
        prepTicketId: null,
        status: { in: ['SENT', 'IN_PROGRESS'] },
        order: {
          sentAt: { not: null },
          session: { status: { not: 'CLOSED' } },
        },
      },
      include: stationLineInclude,
      // FIFO theo thời điểm gửi (BR-B08).
      orderBy: [{ order: { sentAt: 'asc' } }, { id: 'asc' }],
    });
  }

  attachPrepTicket(lineIds: number[], prepTicketId: number, tx: DbTx) {
    if (lineIds.length === 0) return Promise.resolve({ count: 0 });
    return tx.orderLine.updateMany({
      where: { id: { in: lineIds }, prepTicketId: null },
      data: { prepTicketId },
    });
  }

  findSentNotServed(sessionId: number, tx?: DbTx) {
    return this.prisma.client(tx).orderLine.findMany({
      where: {
        order: { sessionId, sentAt: { not: null } },
        status: { in: ['SENT', 'IN_PROGRESS', 'READY'] },
      },
      include: stationLineInclude,
    });
  }
}
