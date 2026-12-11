import { Injectable } from '@nestjs/common';
import type { PrepStation } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

// Chỉ repository này chạm bảng prep_ticket.
@Injectable()
export class PrepTicketRepository {
  constructor(private readonly prisma: PrismaService) {}

  upsertTicket(orderId: number, station: PrepStation, createdAt: Date, tx: DbTx) {
    return tx.prepTicket.upsert({
      where: { orderId_station: { orderId, station } },
      update: {},
      create: { orderId, station, createdAt, printCount: 1 },
    });
  }

  findByOrderAndStation(orderId: number, station: PrepStation, tx?: DbTx) {
    return this.prisma.client(tx).prepTicket.findUnique({
      where: { orderId_station: { orderId, station } },
      include: {
        lines: {
          orderBy: { id: 'asc' },
          include: {
            saleUnit: { include: { menuItem: { select: { name: true } } } },
          },
        },
        order: {
          select: {
            id: true,
            sentAt: true,
            sentBy: { select: { fullName: true } },
            session: {
              select: {
                id: true,
                tables: {
                  where: { detachedAt: null },
                  include: { table: { select: { code: true } } },
                },
              },
            },
          },
        },
      },
    });
  }

  incrementPrintCount(id: number, tx?: DbTx) {
    return this.prisma.client(tx).prepTicket.update({
      where: { id },
      data: { printCount: { increment: 1 } },
    });
  }
}
