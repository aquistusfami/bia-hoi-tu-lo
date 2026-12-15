import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { isUniqueViolation, PrismaService } from '../common/prisma.service.js';
import { ReservationService } from '../reservation/reservation.service.js';
import { type OpenedSession, SessionLifecycleRepository } from './session-lifecycle.repository.js';

export interface OpenSessionInput {
  guestCount: number;
  tableIds: number[];
}

// Vòng đời phiên phục vụ: mở cho khách vãng lai và mở từ lượt đặt (UC-A04); kết thúc, chuyển bàn ở các service khác.
@Injectable()
export class SessionLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionLifecycleRepository,
    private readonly tables: TableService,
    private readonly currentShift: CurrentShift,
    private readonly reservations: ReservationService,
  ) {}

  /** UC-A04 luồng chính (khách vãng lai): mở phiên Đang phục vụ trên các bàn Trống, một giao dịch. */
  async open(input: OpenSessionInput, user: AuthUser): Promise<OpenedSession> {
    const tableIds = [...new Set(input.tableIds)];
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx); // BR-F01
        await this.tables.occupy(tableIds, tx); // BR-A10: khóa hàng, mọi bàn phải đang Trống
        // BR-A04: kiểm sau khi khóa bàn, lượt đặt tạo cùng lúc cũng khóa bàn nên không lọt; bị giữ thì rollback.
        await this.reservations.assertNotHeld(tableIds, tx);
        const qrToken = randomBytes(24).toString('base64url'); // BR-B12: mã ngẫu nhiên, không đoán được
        return this.sessions.create({ guestCount: input.guestCount, assignedStaffId: user.id, qrToken }, tableIds, tx);
      });
    } catch (error) {
      // BR-D09: chỉ mục duy nhất là lớp chặn cuối khi hai nhân viên mở trùng một bàn.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Bàn vừa được mở phiên bởi người khác, vui lòng chọn lại (BR-D09)');
      }
      throw error;
    }
  }

  /** UC-A04 A1, BR-A08, BR-A09: khách đã đặt đến, mở phiên trên đủ các bàn giữ và chuyển lượt sang Đã nhận khách. */
  async openFromReservation(reservationId: number, user: AuthUser, device?: string): Promise<OpenedSession> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx); // BR-F01
        const reservation = await this.reservations.lockBookedForCheckIn(reservationId, tx);
        try {
          await this.tables.occupy(reservation.tableIds, tx); // các bàn giữ phải đang Trống (BR-A08)
        } catch (error) {
          if (error instanceof ConflictException) {
            throw new ConflictException(`Không nhận khách đặt được: ${error.message}`);
          }
          throw error;
        }
        const qrToken = randomBytes(24).toString('base64url'); // BR-B12
        const opened = await this.sessions.create(
          { guestCount: reservation.guestCount, assignedStaffId: user.id, qrToken, reservationId },
          reservation.tableIds,
          tx,
        );
        await this.reservations.markCheckedIn(reservationId, opened.id, user, device, tx); // BR-A09
        return opened;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Bàn của lượt đặt vừa được mở bởi người khác, vui lòng tải lại danh sách');
      }
      throw error;
    }
  }
}
