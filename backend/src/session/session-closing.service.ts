import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { BilledLineGuard } from '../common/billed-line.guard.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import { SessionClosingRepository } from './session-closing.repository.js';

// Kết thúc phiên (UC-F04) và dọn bàn (UC-F05). Ngoại lệ A3 (khách bỏ về): phần phiên và bàn ở closeWrittenOff;
// phần PIN quản ca và hóa đơn thất thu do module thanh toán gọi vào (TV4).
@Injectable()
export class SessionClosingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionClosingRepository,
    private readonly tables: TableService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly currentShift: CurrentShift,
    private readonly billed: BilledLineGuard,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** UC-F04 luồng chính: phiên đã thanh toán đủ và khách đã rời thì đóng phiên, bàn sang Chờ dọn (BR-E14). */
  async close(sessionId: number, guestsLeft: boolean, user: AuthUser): Promise<{ sessionId: number; tableIds: number[] }> {
    // Bước 3–4, A2: khách chưa rời thì không đóng.
    if (!guestsLeft) throw new BadRequestException('Cần xác nhận khách đã rời bàn');
    const { tableIds, qrToken } = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const session = await this.sessions.lockById(sessionId, tx);
      if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
      if (session.status === 'CLOSED') throw new ConflictException('Phiên đã đóng');
      // Bước 2, A1: còn số phải trả hoặc hóa đơn chưa thanh toán thì không đóng (BR-E14, BR-E16).
      // BR-E16: phiên mở nhầm, không có dòng món tính tiền (số phải trả = 0) thì đóng bình thường, không cần duyệt.
      // Đã nhận tiền hoặc còn chuyển khoản Chờ xác nhận (BR-E11) thì vẫn phải xử lý ở thanh toán trước.
      if (
        session.status !== 'PAID' &&
        ((await this.sessions.hasChargeableLines(sessionId, tx)) || (await this.billed.hasPaymentActivity(sessionId, tx)))
      ) {
        throw new ConflictException('Phiên còn số phải trả hoặc hóa đơn chưa thanh toán, hãy thanh toán trước (BR-E14, BR-E16)');
      }
      // Lập hóa đơn rồi mới miễn, trả hết: không để hóa đơn Mở nằm lại ở phiên đã đóng (BR-E16).
      for (const { id, ...before } of await this.billed.discardUnpaid(sessionId, tx))
        await this.audit.record(
          { action: 'INVOICE_DISCARDED', actorId: user.id, target: `invoice:${id}`, reason: 'Đóng phiên không còn gì phải trả', before: { ...before } },
          tx,
        );
      const tableIds = await this.sessions.openTableIds(sessionId, tx);
      await this.sessions.close(sessionId, this.clock.now(), tx); // BR-G10: giờ máy chủ
      await this.tables.release(tableIds, tx); // BR-E14: bàn Chờ dọn, không về Trống ngay
      return { tableIds, qrToken: session.qrToken };
    });
    this.notifyClosed(qrToken);
    return { sessionId, tableIds };
  }

  // BR-B12: chỉ phát sau commit, không gửi thông tin thanh toán sang trang khách.
  notifyClosed(qrToken: string) {
    this.realtime.notifyQr(qrToken, 'session.closed', {});
  }

  /**
   * UC-F04 A3: đóng phiên khi khách bỏ về chưa trả hết (BR-E16). Gọi trong giao dịch của luồng thất thu ở module thanh toán,
   * sau khi quản ca đã duyệt bằng PIN (UC-G04) và hóa đơn chưa trả đã chuyển sang Thất thu. Hàm này chỉ đóng phiên,
   * ghi khoản thất thu, tháo bàn khỏi phiên và đưa các bàn sang Chờ dọn.
   */
  async closeWrittenOff(sessionId: number, writtenOffAmount: number, tx: DbTx) {
    if (!Number.isInteger(writtenOffAmount) || writtenOffAmount <= 0) {
      throw new BadRequestException('Khoản thất thu phải là số nguyên dương (BR-E16)');
    }
    const session = await this.sessions.lockById(sessionId, tx);
    if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
    if (session.status === 'CLOSED') throw new ConflictException('Phiên đã đóng');
    // Phiên đã thanh toán đủ thì không phải thất thu, đóng theo luồng thường.
    if (session.status === 'PAID') throw new ConflictException('Phiên đã thanh toán đủ, hãy đóng theo luồng thường');
    const tableIds = await this.sessions.openTableIds(sessionId, tx);
    await this.sessions.closeWrittenOff(sessionId, writtenOffAmount, this.clock.now(), tx); // BR-G10: giờ máy chủ
    await this.tables.release(tableIds, tx); // BR-E14: bàn Chờ dọn
    return { sessionId, tableIds, qrToken: session.qrToken };
  }

  /** UC-F05: bàn Chờ dọn về Trống khi nhân viên xác nhận đã dọn; nhật ký ghi người xác nhận và thời điểm. */
  async markTableCleaned(tableId: number, user: AuthUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      await this.tables.markCleaned([tableId], tx); // BR-F10: chỉ bàn đang Chờ dọn
      await this.audit.record({ action: 'TABLE_CLEANED', actorId: user.id, target: `table:${tableId}` }, tx);
    });
  }
}
