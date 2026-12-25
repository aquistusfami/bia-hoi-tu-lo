import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { DomainEventBus } from '../common/domain-event.bus.js';
import { PrismaService } from '../common/prisma.service.js';
import type { SessionStatus } from '../generated/prisma/client.js';
import { InvoiceMergeService } from '../payment/invoice-merge.service.js';
import { SessionGroupService } from '../session/session-group.service.js';

export interface MergeInput {
  mergeSessionId: number;
  customersConfirmed: boolean;
}

export interface MergePreview {
  sessionId: number;
  status: SessionStatus;
  orderCount: number;
  paidAmount: number;
}

export interface MergeResult {
  sessionId: number; // phiên còn lại
  mergedSessionId: number; // phiên bị gộp, đã đóng
  status: SessionStatus;
  orderCount: number;
  invoiceCount: number;
  invoiceCodes: string[];
  paidAmount: number;
  tableCodes: string[];
}

// Gộp phiên (UC-D02 A1, BR-D04–D06). Điều phối module session và payment, không tự đọc bảng của hai module đó.
@Injectable()
export class SessionMergeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groups: SessionGroupService,
    private readonly invoices: InvoiceMergeService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly events: DomainEventBus,
    private readonly currentShift: CurrentShift,
  ) {}

  /** Tóm tắt trước khi gộp: số order và số đã trả sẽ chuyển từ phiên bị gộp (A1 bước 3). */
  async preview(sessionId: number): Promise<MergePreview> {
    return this.prisma.$transaction(async (tx) => {
      const session = await this.groups.findSession(sessionId, tx);
      if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
      return {
        sessionId,
        status: session.status,
        orderCount: await this.groups.orderCount(sessionId, tx),
        paidAmount: await this.invoices.paidAmount(sessionId, tx),
      };
    });
  }

  async merge(
    intoSessionId: number,
    input: MergeInput,
    user: AuthUser,
    device?: string,
  ): Promise<MergeResult> {
    if (intoSessionId === input.mergeSessionId) {
      throw new BadRequestException('Phiên bị gộp phải khác phiên còn lại');
    }
    // BR-D04, A4: không bao giờ gộp tự động, phải có xác nhận của đại diện hai nhóm khách.
    if (input.customersConfirmed !== true) {
      throw new BadRequestException('Cần xác nhận đại diện hai nhóm khách đồng ý gộp bàn');
    }
    const mergeSessionId = input.mergeSessionId;
    const changedAt = this.clock.now(); // BR-G10: giờ máy chủ
    const ids = [intoSessionId, mergeSessionId].sort((a, b) => a - b);

    const result = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const locked = await this.groups.lockForMerge(ids, tx);
      if (locked.length !== ids.length) throw new NotFoundException('Có phiên phục vụ không tồn tại');
      const into = locked.find((s) => s.id === intoSessionId)!;
      const merged = locked.find((s) => s.id === mergeSessionId)!;
      if (into.status === 'CLOSED' || merged.status === 'CLOSED') {
        throw new ConflictException('Phiên đã đóng, không gộp được'); // A5
      }

      await this.invoices.assertMergeable(ids, tx); // BR-D06
      const move = await this.groups.mergeInto(mergeSessionId, intoSessionId, changedAt, tx); // BR-D05
      const moved = await this.invoices.moveBySession(mergeSessionId, intoSessionId, tx); // BR-D05
      const unpaid = await this.invoices.hasUnpaidLines(intoSessionId, tx);
      // BR-E14, BR-B01: phiên còn lại đã thanh toán mà nhận order chưa trả thì quay lại Đang phục vụ.
      const status: SessionStatus = into.status === 'PAID' && unpaid ? 'SERVING' : into.status;
      if (status !== into.status) await this.groups.setStatus(intoSessionId, status, tx);

      const reason = 'gộp phiên, đại diện hai nhóm khách đồng ý';
      await this.audit.record(
        {
          action: 'SESSION_MERGED',
          actorId: user.id,
          device,
          target: `session:${intoSessionId}`,
          before: {
            status: into.status,
            tableIds: move.intoTableIdsBefore,
            guestCount: move.guestCount - move.movedGuestCount,
          },
          after: {
            status,
            tableIds: move.intoTableIds,
            guestCount: move.guestCount,
            mergedSessionId: mergeSessionId,
            addedOrderCount: move.orderCount,
            addedInvoiceCount: moved.invoiceCount,
            paidAmount: moved.paidAmount,
          },
          reason,
        },
        tx,
      ); // BR-G05: nhật ký cả hai phiên
      await this.audit.record(
        {
          action: 'SESSION_MERGED',
          actorId: user.id,
          device,
          target: `session:${mergeSessionId}`,
          before: { status: merged.status, tableIds: move.movedTableIds },
          after: { status: 'CLOSED', closeReason: 'MERGED', mergedInto: intoSessionId },
          reason: `${reason}; đã gộp vào phiên ${intoSessionId}`,
        },
        tx,
      );

      return {
        sessionId: intoSessionId,
        mergedSessionId: mergeSessionId,
        status,
        orderCount: move.orderCount,
        invoiceCount: moved.invoiceCount,
        invoiceCodes: moved.invoiceCodes,
        paidAmount: moved.paidAmount,
        tableIds: move.intoTableIds,
        tableCodes: move.intoTableCodes,
      };
    });

    // BR-D02: vị trí mới của các dòng chưa phục vụ cho bếp/quầy, sau khi giao dịch đã commit.
    this.events.publish('session.table_changed', {
      sessionId: intoSessionId,
      fromTableIds: [],
      toTableIds: result.tableIds,
      toTableCodes: result.tableCodes,
      mergedSessionId: result.mergedSessionId,
      changedAt,
    });
    const view: MergeResult = {
      sessionId: result.sessionId,
      mergedSessionId: result.mergedSessionId,
      status: result.status,
      orderCount: result.orderCount,
      invoiceCount: result.invoiceCount,
      invoiceCodes: result.invoiceCodes,
      paidAmount: result.paidAmount,
      tableCodes: result.tableCodes,
    };
    return view;
  }
}
