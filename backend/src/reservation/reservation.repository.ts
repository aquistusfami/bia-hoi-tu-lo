import { Injectable } from '@nestjs/common';
import { Prisma, type ReservationStatus } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

// Bảng reservation, reservation_table thuộc module reservation (docs/05-co-so-du-lieu.md).
const rowSelect = {
  id: true,
  customerName: true,
  phone: true,
  guestCount: true,
  arrivalTime: true,
  note: true,
  status: true,
  extendedUntil: true,
  createdAt: true,
  tables: {
    orderBy: { tableId: 'asc' },
    select: { table: { select: { id: true, code: true, capacity: true } } },
  },
  session: { select: { id: true } },
} satisfies Prisma.ReservationSelect;

export type ReservationRow = Prisma.ReservationGetPayload<{ select: typeof rowSelect }>;

export interface LockedReservation {
  id: number;
  status: ReservationStatus;
  customerName: string;
  guestCount: number;
  arrivalTime: Date;
  extendedUntil: Date | null;
}

export interface HeldTable {
  tableId: number;
  code: string;
  arrivalTime: Date;
}

export interface ReservationUpdateData {
  customerName?: string;
  phone?: string;
  guestCount?: number;
  arrivalTime?: Date;
  note?: string | null;
  extendedUntil?: Date | null;
}

@Injectable()
export class ReservationRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: number, tx: DbTx = this.prisma): Promise<ReservationRow | null> {
    return tx.reservation.findUnique({ where: { id }, select: rowSelect });
  }

  listInWindow(from: Date, until: Date, tx: DbTx = this.prisma): Promise<ReservationRow[]> {
    return tx.reservation.findMany({
      where: { arrivalTime: { gte: from, lt: until } },
      orderBy: { arrivalTime: 'asc' },
      select: rowSelect,
    });
  }

  /** Khóa hàng lượt đặt (FOR UPDATE) để sửa, hủy, gia hạn, không đến không chồng nhau. */
  async lockById(id: number, tx: DbTx): Promise<LockedReservation | null> {
    const rows = await tx.$queryRaw<LockedReservation[]>`
      SELECT id, status::text AS status, customer_name AS "customerName", guest_count AS "guestCount",
             arrival_time AS "arrivalTime", extended_until AS "extendedUntil"
      FROM reservation
      WHERE id = ${id}
      FOR UPDATE`;
    return rows[0] ?? null;
  }

  async tableIdsOf(id: number, tx: DbTx = this.prisma): Promise<number[]> {
    const links = await tx.reservationTable.findMany({
      where: { reservationId: id },
      orderBy: { tableId: 'asc' },
      select: { tableId: true },
    });
    return links.map((l) => l.tableId);
  }

  create(
    data: { customerName: string; phone: string; guestCount: number; arrivalTime: Date; note: string | null },
    tableIds: number[],
    tx: DbTx,
  ): Promise<ReservationRow> {
    return tx.reservation.create({
      data: { ...data, tables: { create: tableIds.map((tableId) => ({ tableId })) } },
      select: rowSelect,
    });
  }

  update(id: number, data: ReservationUpdateData, tx: DbTx): Promise<ReservationRow> {
    return tx.reservation.update({ where: { id }, data, select: rowSelect });
  }

  async replaceTables(id: number, tableIds: number[], tx: DbTx): Promise<void> {
    await tx.reservationTable.deleteMany({ where: { reservationId: id } });
    await tx.reservationTable.createMany({ data: tableIds.map((tableId) => ({ reservationId: id, tableId })) });
  }

  async setStatus(id: number, status: ReservationStatus, tx: DbTx): Promise<void> {
    await tx.reservation.update({ where: { id }, data: { status } });
  }

  /** BR-A03: các bàn đã bị lượt BOOKED khác giữ trong khung giao nhau; bỏ qua chính lượt đang sửa. */
  async conflictingTableIds(
    tableIds: number[],
    start: Date,
    end: Date,
    windowMinutes: number,
    excludeId: number | null,
    tx: DbTx = this.prisma,
  ): Promise<number[]> {
    if (tableIds.length === 0) return [];
    const rows = await tx.$queryRaw<{ tableId: number }[]>`
      SELECT DISTINCT rt.table_id AS "tableId"
      FROM reservation r
      JOIN reservation_table rt ON rt.reservation_id = r.id
      WHERE r.status = 'BOOKED'
        AND r.id <> ${excludeId ?? 0}
        AND rt.table_id IN (${Prisma.join(tableIds)})
        AND r.arrival_time < ${end.toISOString()}::timestamptz
        AND r.arrival_time + make_interval(mins => ${windowMinutes}) > ${start.toISOString()}::timestamptz`;
    return rows.map((r) => r.tableId);
  }

  /** BR-A04: bàn đang bị giữ, tức lượt BOOKED có giờ đến ≤ now + P04 (kể cả lượt đã quá giờ chưa xử lý). */
  heldForTables(tableIds: number[], until: Date, tx: DbTx = this.prisma): Promise<HeldTable[]> {
    if (tableIds.length === 0) return Promise.resolve([]);
    return tx.$queryRaw<HeldTable[]>`
      SELECT rt.table_id AS "tableId", t.code, MIN(r.arrival_time) AS "arrivalTime"
      FROM reservation r
      JOIN reservation_table rt ON rt.reservation_id = r.id
      JOIN dining_table t ON t.id = rt.table_id
      WHERE r.status = 'BOOKED'
        AND r.arrival_time <= ${until.toISOString()}::timestamptz
        AND rt.table_id IN (${Prisma.join(tableIds)})
      GROUP BY rt.table_id, t.code
      ORDER BY MIN(r.arrival_time) ASC`;
  }

  /** BR-A13: giờ đến của lượt BOOKED sớm nhất trên bàn. */
  async firstBookedAt(tableId: number, tx: DbTx): Promise<Date | null> {
    const row = await tx.reservation.findFirst({
      where: { status: 'BOOKED', tables: { some: { tableId } } },
      orderBy: { arrivalTime: 'asc' },
      select: { arrivalTime: true },
    });
    return row?.arrivalTime ?? null;
  }

  heldUntil(until: Date, tx: DbTx = this.prisma): Promise<HeldTable[]> {
    return tx.$queryRaw<HeldTable[]>`
      SELECT rt.table_id AS "tableId", t.code, MIN(r.arrival_time) AS "arrivalTime"
      FROM reservation r
      JOIN reservation_table rt ON rt.reservation_id = r.id
      JOIN dining_table t ON t.id = rt.table_id
      WHERE r.status = 'BOOKED' AND r.arrival_time <= ${until.toISOString()}::timestamptz
      GROUP BY rt.table_id, t.code
      ORDER BY MIN(r.arrival_time) ASC`;
  }

  /** BR-G07: lượt đã kết thúc quá P12 ngày mà còn SĐT. */
  endedBefore(cutoff: Date, tx: DbTx = this.prisma): Promise<{ id: number; customerName: string }[]> {
    return tx.reservation.findMany({
      where: { status: { not: 'BOOKED' }, arrivalTime: { lt: cutoff }, phone: { not: '' } },
      orderBy: { id: 'asc' },
      select: { id: true, customerName: true },
    });
  }

  async anonymize(id: number, shortName: string, tx: DbTx): Promise<void> {
    await tx.reservation.update({ where: { id }, data: { phone: '', customerName: shortName } });
  }
}
