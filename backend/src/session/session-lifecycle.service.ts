import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, Optional } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { isUniqueViolation, PrismaService } from '../common/prisma.service.js';
import { type OpenedSession, SessionLifecycleRepository } from './session-lifecycle.repository.js';

export interface OpenSessionInput {
  guestCount: number;
  tableIds: number[];
}

// Vòng đời phiên phục vụ: mở (UC-A04); kết thúc, chuyển bàn bổ sung ở các việc sau.
@Injectable()
export class SessionLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionLifecycleRepository,
    private readonly tables: TableService,
    @Optional() private readonly currentShift?: CurrentShift,
  ) {}

  /** UC-A04 luồng chính (khách vãng lai): mở phiên Đang phục vụ trên các bàn Trống, một giao dịch. */
  async open(input: OpenSessionInput, user: AuthUser): Promise<OpenedSession> {
    const tableIds = [...new Set(input.tableIds)];
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (this.currentShift) await this.currentShift.require(user.id, tx); // BR-F01
        await this.tables.occupy(tableIds, tx); // BR-A10: khóa hàng, mọi bàn phải đang Trống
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
}
