import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService, maskPhones } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { ParamService } from '../common/param.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { ReservationStatus } from '../generated/prisma/client.js';
import { PhoneCipher, shortenName } from './phone-cipher.js';
import { type HeldTable, type ReservationRow, ReservationRepository } from './reservation.repository.js';
import { addMinutes, bookingWindow } from './reservation-window.js';

// BR-G05: lý do hủy lượt đặt chọn từ danh sách; chọn "khác" thì phải nhập ghi chú.
export const CANCEL_REASON_LABELS = {
  CUSTOMER_CHANGED_MIND: 'khách đổi ý',
  PARTY_GREW: 'khách đông thêm',
  TABLE_NOISY_OR_BROKEN: 'bàn ồn hoặc hỏng',
  RECORDING_MISTAKE: 'nhầm khi ghi',
  OTHER: 'khác',
} as const;
export type CancelReason = keyof typeof CANCEL_REASON_LABELS;

export interface CreateReservationInput {
  customerName: string;
  phone: string;
  guestCount: number;
  arrivalTime: Date;
  note?: string;
  tableIds: number[];
}

export interface UpdateReservationInput {
  customerName?: string;
  phone?: string;
  guestCount?: number;
  arrivalTime?: Date;
  note?: string;
  tableIds?: number[];
}

export interface ReservationView {
  id: number;
  customerName: string;
  phone: string;
  guestCount: number;
  arrivalTime: Date;
  note: string | null;
  status: ReservationStatus;
  extendedUntil: Date | null;
  overdue: boolean;
  canExtend: boolean;
  tables: { id: number; code: string; capacity: number }[];
  sessionId: number | null;
}

export interface AvailableTable {
  id: number;
  code: string;
  capacity: number;
  areaName: string;
}

// Đặt bàn (UC-A01), sửa/hủy (UC-A02), gia hạn/không đến (UC-A03), bàn giữ cho khách đã đặt (BR-A04, UC-A04).
@Injectable()
export class ReservationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reservations: ReservationRepository,
    private readonly tables: TableService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly params: ParamService,
    private readonly currentShift: CurrentShift,
    private readonly phones: PhoneCipher,
  ) {}

  /** UC-A01: tạo lượt đặt, kiểm BR-A01, BR-A02, BR-A03; khóa hàng các bàn để chống đặt trùng. */
  async create(input: CreateReservationInput, user: AuthUser, device?: string): Promise<ReservationView> {
    const now = this.clock.now();
    if (input.arrivalTime.getTime() <= now.getTime()) {
      throw new BadRequestException('Giờ đến đã qua, chọn giờ khác'); // BR-A01
    }
    const tableIds = [...new Set(input.tableIds)];
    const windowMinutes = await this.windowMinutes();
    const p01 = await this.minutes('P01');
    const { start, end } = bookingWindow(input.arrivalTime, windowMinutes);

    const row = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const locked = await this.lockTables(tableIds, tx);
      this.assertInUse(locked); // BR-A13
      this.assertCapacity(locked, input.guestCount); // BR-A02
      await this.assertNoOverlap(tableIds, locked, start, end, windowMinutes, null, tx); // BR-A03
      const created = await this.reservations.create(
        {
          customerName: input.customerName.trim(),
          phone: this.phones.encrypt(input.phone.trim()), // BR-G06
          guestCount: input.guestCount,
          arrivalTime: input.arrivalTime,
          note: input.note?.trim() || null,
        },
        tableIds,
        tx,
      );
      await this.audit.record(
        {
          action: 'RESERVATION_CREATED',
          actorId: user.id,
          device,
          target: `reservation:${created.id}`,
          after: this.summary(created),
        },
        tx,
      ); // BR-G05
      return created;
    });
    return this.view(row, user.role, p01, now);
  }

  /** UC-A02: lượt đặt theo ngày, tìm theo tên hoặc SĐT; SĐT che theo vai trò (BR-G06). */
  async list(input: { date?: string; q?: string }, user: AuthUser): Promise<ReservationView[]> {
    const now = this.clock.now();
    const date = input.date ?? this.localDate(now);
    const from = new Date(`${date}T00:00:00`);
    if (Number.isNaN(from.getTime())) throw new BadRequestException('Ngày không hợp lệ');
    const until = addMinutes(from, 24 * 60);
    const [rows, p01] = await Promise.all([this.reservations.listInWindow(from, until), this.minutes('P01')]);
    const q = input.q?.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (!q) return true;
        const phone = row.phone ? (this.phones.decrypt(row.phone) ?? '') : '';
        return row.customerName.toLowerCase().includes(q) || phone.includes(q);
      })
      .map((row) => this.view(row, user.role, p01, now));
  }

  /** UC-A01 A2: bàn còn nhận được cho khung giờ (chỉ bàn Trống và không bị lượt khác giữ). */
  async available(arrivalTime: Date, excludeId?: number): Promise<AvailableTable[]> {
    const windowMinutes = await this.windowMinutes();
    const { start, end } = bookingWindow(arrivalTime, windowMinutes);
    const plan = await this.tables.floorPlan();
    const candidates = plan.flatMap((area) =>
      area.tables
        .filter((t) => t.status === 'AVAILABLE')
        .map((t) => ({ id: t.id, code: t.code, capacity: t.capacity, areaName: area.name })),
    );
    const conflicts = new Set(
      await this.reservations.conflictingTableIds(
        candidates.map((t) => t.id),
        start,
        end,
        windowMinutes,
        excludeId ?? null,
      ),
    );
    return candidates.filter((t) => !conflicts.has(t.id));
  }

  /** BR-A04: bàn đang bị giữ trong cửa sổ P04 để sơ đồ bàn hiện dấu "Đã đặt". */
  async heldTables(): Promise<HeldTable[]> {
    const p04 = await this.minutes('P04');
    return this.reservations.heldUntil(addMinutes(this.clock.now(), p04));
  }

  /** BR-A04: khách vãng lai và bàn đích khi chuyển bàn không được dùng bàn đang bị giữ. */
  async assertNotHeld(tableIds: number[], tx?: DbTx): Promise<void> {
    const ids = [...new Set(tableIds)];
    if (ids.length === 0) return;
    const p04 = await this.minutes('P04');
    const held = await this.reservations.heldForTables(ids, addMinutes(this.clock.now(), p04), tx);
    if (held.length === 0) return;
    const list = held.map((h) => `bàn ${h.code} lúc ${this.hhmm(h.arrivalTime)}`).join(', ');
    throw new ConflictException(`Đã có khách đặt ${list}, bàn đang được giữ`);
  }

  /** BR-A13 (TableBookingGuard): bàn còn lượt đặt thì chưa chia, chưa ngừng sử dụng được. */
  async assertNoBooking(tableId: number, tx: DbTx): Promise<void> {
    const at = await this.reservations.firstBookedAt(tableId, tx);
    if (at)
      throw new ConflictException(
        `Bàn còn lượt đặt lúc ${this.hhmm(at)} ngày ${at.getDate()}/${at.getMonth() + 1}, đổi bàn cho lượt đặt đó trước`,
      );
  }

  /** UC-A02: sửa giờ/số khách/bàn/ghi chú; kiểm lại BR-A02, BR-A03 và bỏ qua chính lượt này. */
  async update(id: number, input: UpdateReservationInput, user: AuthUser, device?: string): Promise<ReservationView> {
    const now = this.clock.now();
    if (input.arrivalTime && input.arrivalTime.getTime() <= now.getTime()) {
      throw new BadRequestException('Giờ đến đã qua, chọn giờ khác'); // BR-A01
    }
    const windowMinutes = await this.windowMinutes();
    const p01 = await this.minutes('P01');

    const row = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const current = await this.reservations.lockById(id, tx);
      if (!current) throw new NotFoundException('Lượt đặt không tồn tại');
      if (current.status !== 'BOOKED') throw new ConflictException('Lượt đặt không còn chờ khách, chỉ xem được');
      const currentTableIds = await this.reservations.tableIdsOf(id, tx);
      const tableIds = input.tableIds ? [...new Set(input.tableIds)] : currentTableIds;
      const arrivalTime = input.arrivalTime ?? current.arrivalTime;
      const guestCount = input.guestCount ?? current.guestCount;
      const locked = await this.lockTables([...new Set([...currentTableIds, ...tableIds])], tx);
      this.assertInUse(locked.filter((t) => !currentTableIds.includes(t.id))); // BR-A13: chỉ xét bàn mới chọn
      this.assertCapacity(locked.filter((t) => tableIds.includes(t.id)), guestCount); // BR-A02
      const { start, end } = bookingWindow(arrivalTime, windowMinutes);
      await this.assertNoOverlap(tableIds, locked, start, end, windowMinutes, id, tx); // BR-A05, BR-A03

      await this.reservations.update(
        id,
        {
          ...(input.customerName !== undefined ? { customerName: input.customerName.trim() } : {}),
          ...(input.phone !== undefined ? { phone: this.phones.encrypt(input.phone.trim()) } : {}),
          guestCount,
          arrivalTime,
          ...(input.note !== undefined ? { note: input.note.trim() || null } : {}),
        },
        tx,
      );
      if (input.tableIds) await this.reservations.replaceTables(id, tableIds, tx);
      const updated = await this.reservations.findById(id, tx);
      if (!updated) throw new NotFoundException('Lượt đặt không tồn tại');
      await this.audit.record(
        {
          action: 'RESERVATION_UPDATED',
          actorId: user.id,
          device,
          target: `reservation:${id}`,
          before: {
            customerName: current.customerName,
            guestCount: current.guestCount,
            arrivalTime: current.arrivalTime.toISOString(),
            tableIds: currentTableIds,
          },
          after: this.summary(updated),
        },
        tx,
      ); // BR-G05
      return updated;
    });
    return this.view(row, user.role, p01, now);
  }

  /** UC-A02: hủy lượt đặt, giữ bản ghi và lý do trong nhật ký; bàn được giải phóng ngay (BR-A06). */
  async cancel(id: number, reason: CancelReason, note: string | undefined, user: AuthUser, device?: string): Promise<void> {
    const label = CANCEL_REASON_LABELS[reason];
    if (!label) throw new BadRequestException('Lý do hủy không hợp lệ');
    if (reason === 'OTHER' && !note?.trim()) {
      throw new BadRequestException('Chọn "khác" thì phải nhập ghi chú');
    }
    await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const current = await this.reservations.lockById(id, tx);
      if (!current) throw new NotFoundException('Lượt đặt không tồn tại');
      if (current.status !== 'BOOKED') throw new ConflictException('Chỉ hủy được lượt đang chờ khách');
      await this.reservations.setStatus(id, 'CANCELLED', tx);
      await this.audit.record(
        {
          action: 'RESERVATION_CANCELLED',
          actorId: user.id,
          device,
          target: `reservation:${id}`,
          before: { status: current.status },
          after: { status: 'CANCELLED' },
          reason: note?.trim() ? `${label}: ${note.trim()}` : label,
        },
        tx,
      ); // BR-G05
    });
  }

  /** UC-A03: quá giờ đến + P01 thì gia hạn một lần thêm P01 kể từ lúc xác nhận (BR-A07). */
  async extend(id: number, user: AuthUser, device?: string): Promise<void> {
    const p01 = await this.minutes('P01');
    const now = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const current = await this.reservations.lockById(id, tx);
      if (!current) throw new NotFoundException('Lượt đặt không tồn tại');
      if (current.status !== 'BOOKED') throw new ConflictException('Lượt đặt không còn chờ khách');
      if (current.extendedUntil) throw new ConflictException('Lượt đặt đã gia hạn một lần, chỉ còn xác nhận không đến');
      if (!this.isOverdue(current, p01, now)) {
        throw new ConflictException('Chưa quá giờ hẹn, chưa cần gia hạn');
      }
      const extendedUntil = addMinutes(now, p01);
      await this.reservations.update(id, { extendedUntil }, tx);
      await this.audit.record(
        {
          action: 'RESERVATION_EXTENDED',
          actorId: user.id,
          device,
          target: `reservation:${id}`,
          before: { extendedUntil: null },
          after: { extendedUntil: extendedUntil.toISOString() },
        },
        tx,
      ); // BR-G05
    });
  }

  /** UC-A03: nhân viên xác nhận khách không đến; bàn hết bị giữ (BR-A07). */
  async noShow(id: number, user: AuthUser, device?: string): Promise<void> {
    const p01 = await this.minutes('P01');
    const now = this.clock.now();
    await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const current = await this.reservations.lockById(id, tx);
      if (!current) throw new NotFoundException('Lượt đặt không tồn tại');
      if (current.status !== 'BOOKED') throw new ConflictException('Lượt đặt không còn chờ khách');
      if (!this.isOverdue(current, p01, now)) {
        throw new ConflictException('Chưa quá giờ hẹn, chưa xác nhận không đến được');
      }
      await this.reservations.setStatus(id, 'NO_SHOW', tx);
      await this.audit.record(
        {
          action: 'RESERVATION_NO_SHOW',
          actorId: user.id,
          device,
          target: `reservation:${id}`,
          after: { status: 'NO_SHOW', confirmedAt: now.toISOString(), confirmedBy: user.id },
        },
        tx,
      ); // BR-G05
    });
  }

  /** UC-A04: khóa lượt đặt và trả các bàn giữ để mở phiên trong cùng giao dịch (BR-A09). */
  async lockBookedForCheckIn(id: number, tx: DbTx): Promise<{ id: number; guestCount: number; tableIds: number[] }> {
    const row = await this.reservations.lockById(id, tx);
    if (!row) throw new NotFoundException('Lượt đặt không tồn tại');
    if (row.status !== 'BOOKED') throw new ConflictException('Lượt đặt không còn chờ khách, không nhận khách được');
    return { id, guestCount: row.guestCount, tableIds: await this.reservations.tableIdsOf(id, tx) };
  }

  async markCheckedIn(id: number, sessionId: number, user: AuthUser, device: string | undefined, tx: DbTx): Promise<void> {
    await this.reservations.setStatus(id, 'CHECKED_IN', tx);
    await this.audit.record(
      {
        action: 'RESERVATION_CHECKED_IN',
        actorId: user.id,
        device,
        target: `reservation:${id}`,
        after: { status: 'CHECKED_IN', sessionId },
      },
      tx,
    ); // BR-G05
  }

  /** BR-G07: lượt đã kết thúc quá P12 ngày thì xóa SĐT, tên giữ dạng viết tắt. */
  async purgeExpiredPhones(): Promise<number> {
    const p12 = await this.params.get<{ days: number }>('P12');
    const cutoff = addMinutes(this.clock.now(), -p12.days * 24 * 60);
    return this.prisma.$transaction(async (tx) => {
      const rows = await this.reservations.endedBefore(cutoff, tx);
      for (const row of rows) await this.reservations.anonymize(row.id, shortenName(row.customerName), tx);
      return rows.length;
    });
  }

  private async lockTables(tableIds: number[], tx: DbTx) {
    const rows = await this.tables.lockForBooking(tableIds, tx);
    if (rows.length !== tableIds.length) throw new NotFoundException('Có bàn không tồn tại');
    return rows;
  }

  /** BR-A13: màn đặt bàn mở từ trước vẫn có thể gửi bàn vừa ngừng sử dụng; kiểm sau khi khóa hàng. */
  private assertInUse(tables: { code: string; status: string }[]): void {
    const off = tables.filter((t) => t.status === 'OUT_OF_SERVICE').map((t) => t.code);
    if (off.length) throw new ConflictException(`Bàn ${off.join(', ')} đang ngừng sử dụng, chọn bàn khác`);
  }

  private assertCapacity(tables: { capacity: number }[], guestCount: number): void {
    const capacity = tables.reduce((sum, t) => sum + t.capacity, 0);
    if (capacity < guestCount) {
      throw new BadRequestException(`Các bàn đã chọn có ${capacity} chỗ, thiếu ${guestCount - capacity} chỗ`);
    }
  }

  private async assertNoOverlap(
    tableIds: number[],
    locked: { id: number; code: string }[],
    start: Date,
    end: Date,
    windowMinutes: number,
    excludeId: number | null,
    tx: DbTx,
  ): Promise<void> {
    const conflicts = await this.reservations.conflictingTableIds(tableIds, start, end, windowMinutes, excludeId, tx);
    if (conflicts.length === 0) return;
    const codes = locked.filter((t) => conflicts.includes(t.id)).map((t) => t.code);
    throw new ConflictException(`Bàn ${codes.join(', ')} đã có lượt đặt chồng khung giờ, chọn bàn hoặc giờ khác`);
  }

  private view(row: ReservationRow, role: AuthUser['role'], p01: number, now: Date): ReservationView {
    const plain = row.phone ? this.phones.decrypt(row.phone) : '';
    const fullPhone = role === 'PHUC_VU' || role === 'THU_NGAN' || role === 'QUAN_CA'; // BR-G06
    const overdue = row.status === 'BOOKED' && this.isOverdue(row, p01, now);
    return {
      id: row.id,
      customerName: row.customerName,
      phone: !plain ? '' : fullPhone ? plain : maskPhones(plain),
      guestCount: row.guestCount,
      arrivalTime: row.arrivalTime,
      note: row.note,
      status: row.status,
      extendedUntil: row.extendedUntil,
      overdue,
      canExtend: overdue && !row.extendedUntil,
      tables: row.tables.map((t) => t.table),
      sessionId: row.session?.id ?? null,
    };
  }

  private isOverdue(row: { arrivalTime: Date; extendedUntil: Date | null }, p01: number, now: Date): boolean {
    const deadline = row.extendedUntil ?? addMinutes(row.arrivalTime, p01);
    return now.getTime() > deadline.getTime();
  }

  private summary(row: ReservationRow) {
    return {
      customerName: row.customerName,
      guestCount: row.guestCount,
      arrivalTime: row.arrivalTime.toISOString(),
      tableIds: row.tables.map((t) => t.table.id),
      note: row.note,
    };
  }

  private async minutes(code: string): Promise<number> {
    const p = await this.params.get<{ minutes: number }>(code);
    return p.minutes;
  }

  private async windowMinutes(): Promise<number> {
    return (await this.minutes('P02')) + (await this.minutes('P03'));
  }

  private localDate(at: Date): string {
    const mm = String(at.getMonth() + 1).padStart(2, '0');
    const dd = String(at.getDate()).padStart(2, '0');
    return `${at.getFullYear()}-${mm}-${dd}`;
  }

  private hhmm(at: Date): string {
    return at.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }
}
