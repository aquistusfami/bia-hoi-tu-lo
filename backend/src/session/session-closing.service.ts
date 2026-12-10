import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { PrismaService } from '../common/prisma.service.js';
import { SessionClosingRepository } from './session-closing.repository.js';

// Kết thúc phiên (UC-F04) và dọn bàn (UC-F05). Ngoại lệ A3 (khách bỏ về, thất thu có quản ca duyệt PIN) chưa làm.
@Injectable()
export class SessionClosingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionClosingRepository,
    private readonly tables: TableService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    @Optional() private readonly currentShift?: CurrentShift,
  ) {}

  /** UC-F04 luồng chính: phiên đã thanh toán đủ và khách đã rời thì đóng phiên, bàn sang Chờ dọn (BR-E14). */
  async close(sessionId: number, guestsLeft: boolean, user: AuthUser): Promise<{ sessionId: number; tableIds: number[] }> {
    // Bước 3–4, A2: khách chưa rời thì không đóng.
    if (!guestsLeft) throw new BadRequestException('Cần xác nhận khách đã rời bàn');
    return this.prisma.$transaction(async (tx) => {
      if (this.currentShift) await this.currentShift.require(user.id, tx); // BR-F01
      const session = await this.sessions.lockById(sessionId, tx);
      if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
      if (session.status === 'CLOSED') throw new ConflictException('Phiên đã đóng');
      // Bước 2, A1: còn số phải trả hoặc hóa đơn chưa thanh toán thì không đóng (BR-E14, BR-E16).
      if (session.status !== 'PAID') {
        throw new ConflictException('Phiên còn số phải trả hoặc hóa đơn chưa thanh toán, hãy thanh toán trước (BR-E14, BR-E16)');
      }
      const tableIds = await this.sessions.openTableIds(sessionId, tx);
      await this.sessions.close(sessionId, this.clock.now(), tx); // BR-G10: giờ máy chủ
      await this.tables.release(tableIds, tx); // BR-E14: bàn Chờ dọn, không về Trống ngay
      return { sessionId, tableIds };
    });
  }

  /** UC-F05: bàn Chờ dọn về Trống khi nhân viên xác nhận đã dọn; nhật ký ghi người xác nhận và thời điểm. */
  async markTableCleaned(tableId: number, user: AuthUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (this.currentShift) await this.currentShift.require(user.id, tx); // BR-F01
      await this.tables.markCleaned([tableId], tx); // BR-F10: chỉ bàn đang Chờ dọn
      await this.audit.record({ action: 'table.cleaned', actorId: user.id, target: `table:${tableId}` }, tx);
    });
  }
}
