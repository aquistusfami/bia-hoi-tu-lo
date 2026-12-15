import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { CreateReservationInput } from './reservation.schemas.js';
import { encryptPhone } from './reservation-phone.js';

@Injectable()
export class ReservationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.client().reservation.findMany({
      include: {
        tables: {
          include: { table: true },
        },
      },
      orderBy: { arrivalTime: 'asc' },
    });
  }

  findById(id: number, tx?: DbTx) {
    return this.prisma.client(tx).reservation.findUnique({
      where: { id },
      include: {
        tables: {
          include: { table: true },
        },
      },
    });
  }

  findTables(tableIds: number[], tx: DbTx) {
    return tx.table.findMany({
      where: {
        id: { in: tableIds },
      },
    });
  }

  findOverlapping(
    tableIds: number[],
    from: Date,
    to: Date,
    tx: DbTx,
  ) {
    return tx.reservation.findFirst({
      where: {
        status: 'BOOKED',
        arrivalTime: {
          gt: from,
          lt: to,
        },
        tables: {
          some: {
            tableId: { in: tableIds },
          },
        },
      },
    });
  }

  create(input: CreateReservationInput, tx: DbTx) {
    return tx.reservation.create({
      data: {
        customerName: input.customerName,
        phone: encryptPhone(input.phone),
        guestCount: input.guestCount,
        arrivalTime: new Date(input.arrivalTime),
        note: input.note,
        status: 'BOOKED',
        tables: {
          create: input.tableIds.map((tableId) => ({
            tableId,
          })),
        },
      },
      include: {
        tables: {
          include: { table: true },
        },
      },
    });
  }
}