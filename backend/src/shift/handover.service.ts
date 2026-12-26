import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AccountService } from '../auth/account.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ClockService } from '../common/clock.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { InvoiceService } from '../payment/invoice.service.js';
import { type OpenWorkSession, SessionService } from '../session/session.service.js';
import { ShiftRepository } from './shift.repository.js';

// Việc dở lúc lập biên bản (BR-F05), lưu vào handover.snapshot.
export interface HandoverSnapshot {
  sessions: OpenWorkSession[];
  unpaidInvoices: { id: number; code: string; sessionId: number; status: string }[];
  pendingExcess: { paymentId: number; invoiceId: number; amount: number }[];
}

export interface SubmitHandoverInput {
  expectedPreviewHash: string;
  intendedReceiverId?: number;
  note?: string;
}

const isEmpty = (s: HandoverSnapshot) => !s.sessions.length && !s.unpaidInvoices.length && !s.pendingExcess.length;
// BR-F02: phiên người giao đã ghi vào biên bản, để chuyển cả phiên nằm ngoài khu vực của ca.
export const handedOverSessions = (h: { snapshot: unknown; fromShift: { staffId: number } }) => ({
  staffId: h.fromShift.staffId,
  sessionIds: (h.snapshot as HandoverSnapshot).sessions.map((s) => s.id),
});
const hashOf = (s: HandoverSnapshot) => createHash('sha256').update(JSON.stringify(s)).digest('base64url');

// UC-F02 ★ Bàn giao, kết thúc ca (NV17). Thiết kế: docs/dac-ta/nhom-fg-phan-tich-thiet-ke.md mục 4.
// shortcut: chưa có thu hộ (phục vụ chưa được thu tiền ở bản Bắt buộc) nên collectedOnBehalf = 0, không có A2; làm khi cài thu hộ.
// Duyệt bằng PIN (A6, UC-G04): ShiftController kiểm PIN rồi truyền quản ca duyệt vào approve/reject.
@Injectable()
export class HandoverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shifts: ShiftRepository,
    private readonly accounts: AccountService,
    private readonly sessions: SessionService,
    private readonly invoices: InvoiceService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  private async snapshot(staffId: number, areaIds: number[], tx?: DbTx): Promise<HandoverSnapshot> {
    const sessions = await this.sessions.getOpenWorkForStaff(staffId, areaIds, tx);
    const money = await this.invoices.getUnsettledForSessions(sessions.map((s) => s.id), tx);
    return { sessions, ...money };
  }

  // Bước 2–7: xem trước biên bản; chỉ để hiển thị, POST đọc lại dữ liệu (thiết kế 4.1).
  async preview(user: AuthUser) {
    const shift = await this.shifts.findOpenByStaff(user.id);
    if (!shift) throw new ForbiddenException('Bạn chưa nhận ca'); // BR-F01
    const snapshot = await this.snapshot(user.id, shift.areas.map((a) => a.areaId));
    return { shiftId: shift.id, snapshot, previewHash: hashOf(snapshot), needsReceiver: !isEmpty(snapshot) };
  }

  // Bước 8–11: gửi bàn giao. Ca sang Đã bàn giao; phiên, order, hóa đơn giữ nguyên (BR-F03).
  async submit(user: AuthUser, input: SubmitHandoverInput, device?: string) {
    // A3: thu ngân kết thúc ca bằng chốt ca (UC-F03).
    if (user.role === 'THU_NGAN') throw new BadRequestException('Thu ngân kết thúc ca bằng chốt ca, đối soát tiền');
    return this.prisma.$transaction(async (tx) => {
      const shift = await this.shifts.lockOpenByStaff(user.id, tx);
      if (!shift) throw new ForbiddenException('Bạn chưa nhận ca'); // BR-F01
      const snapshot = await this.snapshot(user.id, shift.areas.map((a) => a.areaId), tx);
      if (hashOf(snapshot) !== input.expectedPreviewHash)
        throw new ConflictException({ message: 'Việc dở đã thay đổi, xem lại biên bản trước khi gửi', snapshot, previewHash: hashOf(snapshot) });

      const now = this.clock.now(); // BR-G10
      let handoverId: number | null = null;
      if (!isEmpty(snapshot)) {
        // BR-F04: còn việc dở thì phải bàn giao cho người nhận hoặc quản ca.
        if (!input.intendedReceiverId) throw new BadRequestException('Còn việc dở, chọn người nhận bàn giao (BR-F04)');
        if (input.intendedReceiverId === user.id) throw new BadRequestException('Không bàn giao cho chính mình');
        if (!(await this.accounts.isReceiver(input.intendedReceiverId, user.id, tx)))
          throw new BadRequestException('Người nhận phải là phục vụ hoặc quản ca đang hoạt động'); // UC-F01 A1
        const h = await this.shifts.createHandover(
          { fromShiftId: shift.id, intendedReceiverId: input.intendedReceiverId, createdAt: now, note: input.note, snapshot: snapshot as never },
          tx,
        );
        handoverId = h.id;
      } // A1: không còn việc dở thì không lập biên bản, chờ quản ca duyệt.
      await this.shifts.markHandedOver(shift.id, now, tx);
      await this.audit.record(
        { action: 'SHIFT_HANDED_OVER', actorId: user.id, device, target: `shift:${shift.id}`, after: { handoverId, intendedReceiverId: input.intendedReceiverId ?? null } },
        tx,
      );
      return { shiftId: shift.id, handoverId };
    });
  }

  // A8 (người nhận đang có ca mở) và A4 (quản ca nhận thay, takeOver). Bước 24–30 thiết kế 4.1.
  async confirm(user: AuthUser, handoverId: number, takeOver: boolean, device?: string) {
    return this.prisma.$transaction(async (tx) => {
      const own = await this.shifts.lockOpenByStaff(user.id, tx); // khóa ca nhận trước handover
      if (!own) throw new ForbiddenException('Bạn chưa nhận ca'); // BR-F01
      const h = await this.shifts.findHandover(handoverId, tx);
      if (!h) throw new NotFoundException('Không có biên bản bàn giao');
      if (h.confirmedAt) {
        if (h.toShiftId === own.id) return { handoverId, toShiftId: own.id }; // gửi lại: trả kết quả cũ
        throw new ConflictException('Biên bản đã có người nhận');
      }
      if (h.intendedReceiverId !== user.id && !(takeOver && user.role === 'QUAN_CA'))
        throw new ForbiddenException('Biên bản không giao cho bạn');

      const now = this.clock.now();
      if ((await this.shifts.confirmHandovers([handoverId], own.id, now, tx)) !== 1)
        throw new ConflictException('Biên bản vừa được người khác nhận');
      const areaIds = h.fromShift.areas.map((a) => a.areaId);
      await this.shifts.attachAreas(own.id, areaIds, now, tx);
      const sessions = await this.sessions.transferAssignedStaff(areaIds, user.id, [handedOverSessions(h)], tx); // BR-F02
      await this.audit.record(
        { action: 'HANDOVER_CONFIRMED', actorId: user.id, device, target: `handover:${handoverId}`, after: { toShiftId: own.id, takeOver, areaIds, sessions } },
        tx,
      );
      return { handoverId, toShiftId: own.id };
    });
  }

  // Bước 17–20: quản ca duyệt kết thúc ca; ca Đã đóng không sửa nữa (BR-F09).
  async approve(user: AuthUser, shiftId: number, device?: string) {
    return this.prisma.$transaction(async (tx) => {
      const shift = await this.shifts.lockShift(shiftId, tx);
      if (!shift) throw new NotFoundException('Không có ca');
      if (shift.status !== 'HANDED_OVER') throw new ConflictException('Ca chưa bàn giao hoặc đã đóng');
      const h = shift.handoverFrom;
      if (h && !h.confirmedAt) throw new ConflictException('Biên bản chưa có người nhận; quản ca có thể nhận thay');
      if (h) await this.shifts.approveHandover(h.id, user.id, tx);
      if (shift.cashClosing) await this.shifts.confirmCashClosing(shiftId, user.id, tx); // UC-F03 bước 7, BR-F07
      await this.shifts.close(shiftId, tx);
      // BR-G04: người duyệt ghi riêng với người thực hiện (nhân viên kết thúc ca).
      await this.audit.record(
        { action: 'SHIFT_CLOSED', actorId: shift.staffId, approverId: user.id, device, target: `shift:${shiftId}`, after: { handoverId: h?.id ?? null } },
        tx,
      );
      return { shiftId, status: 'CLOSED' as const };
    });
  }

  // A5: từ chối duyệt; ca giữ Đã bàn giao, biên bản không sửa.
  async reject(user: AuthUser, shiftId: number, reason: string, device?: string) {
    return this.prisma.$transaction(async (tx) => {
      const shift = await this.shifts.lockShift(shiftId, tx);
      if (!shift) throw new NotFoundException('Không có ca');
      if (shift.status !== 'HANDED_OVER') throw new ConflictException('Ca chưa bàn giao hoặc đã đóng');
      // Chờ duyệt mà thu ngân đã nhận ca mới thì không mở lại được ca cũ (shift_open_staff_key).
      if (shift.cashClosing && (await this.shifts.lockOpenByStaff(shift.staffId, tx)))
        throw new ConflictException('Thu ngân đã nhận ca mới, không mở lại ca cũ để đếm lại được. Duyệt ca này, chênh lệch ghi vào ca hiện tại (BR-F09)');
      await this.audit.record(
        { action: 'SHIFT_CLOSURE_REJECTED', actorId: shift.staffId, approverId: user.id, device, target: `shift:${shiftId}`, reason },
        tx,
      );
      // UC-F03 A5: ca thu ngân về Mở để đếm lại. UC-F02 A5: ca giữ Đã bàn giao, nhân viên bổ sung.
      if (shift.cashClosing) {
        await this.shifts.reopen(shiftId, tx);
        return { shiftId, status: 'OPEN' as const };
      }
      return { shiftId, status: shift.status };
    });
  }

  // A5: bổ sung đính kèm biên bản gốc (chỉ ghi thêm), rồi quản ca duyệt lại.
  async addAddendum(user: AuthUser, handoverId: number, content: string, device?: string) {
    return this.prisma.$transaction(async (tx) => {
      const h = await this.shifts.findHandover(handoverId, tx);
      if (!h) throw new NotFoundException('Không có biên bản bàn giao');
      if (h.fromShift.staffId !== user.id && user.role !== 'QUAN_CA') throw new ForbiddenException('Không phải biên bản của bạn');
      if (h.fromShift.status !== 'HANDED_OVER') throw new ConflictException('Ca đã đóng, không bổ sung được (BR-F09)');
      const a = await this.shifts.addAddendum({ handoverId, authorId: user.id, content, createdAt: this.clock.now() }, tx);
      await this.audit.record({ action: 'HANDOVER_ADDENDUM', actorId: user.id, device, target: `handover:${handoverId}`, after: { content } }, tx);
      return a;
    });
  }

  async closure(user: AuthUser, shiftId: number) {
    const shift = await this.shifts.findOwnClosure(shiftId, user.id);
    if (!shift) throw new NotFoundException('Không tìm thấy ca của bạn');
    const reason = shift.status === 'CLOSED' ? null : await this.audit.shiftRejection(shiftId);
    return { status: shift.status, reason, handoverId: shift.handoverFrom?.id ?? null };
  }

  listHandedOver() {
    return this.shifts.listHandedOver();
  }

  listPending(user: AuthUser) {
    return this.shifts.listPendingHandovers(user.role === 'QUAN_CA' ? undefined : user.id);
  }

  listReceivers(user: AuthUser) {
    return this.accounts.listReceivers(user.id);
  }
}
