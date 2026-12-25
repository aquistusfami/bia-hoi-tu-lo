import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentShift } from '../common/current-shift.js';
import { ParamService } from '../common/param.service.js';
import { PrismaService } from '../common/prisma.service.js';
import { conflict, InvoiceService } from './invoice.service.js';
import {
  type CheckoutSession,
  ROLE_NOTIFIER,
  type RoleNotifier,
  SESSION_BILLING,
  type SessionBilling,
  type UnservedLine,
} from './ports.js';

/** P19 trong bảng param (prisma/seed.ts). */
export interface SellerParam {
  name: string;
  address: string;
  taxCode: string;
}

export interface CheckoutRequest {
  sessionId: number;
  unserved: UnservedLine[]; // còn dòng nào thì chưa lập được tạm tính (UC-E01 A1)
  itemsChecked: boolean; // đã kiểm đồ thì sang thẳng tạm tính (BR-E02)
}

// UC-E01 bước 1–3: yêu cầu thanh toán; danh sách phiên và thông tin người bán cho màn hình thu ngân.
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly params: ParamService,
    private readonly currentShift: CurrentShift,
    @Inject(SESSION_BILLING) private readonly session: SessionBilling,
    @Inject(ROLE_NOTIFIER) private readonly notifier: RoleNotifier,
    private readonly invoices: InvoiceService,
  ) {}

  listSessions(): Promise<CheckoutSession[]> {
    return this.session.listForCheckout();
  }

  /** P19: in trên phiếu tạm tính, hóa đơn (UC-E02 bước 9). */
  seller(): Promise<SellerParam> {
    return this.params.get<SellerParam>('P19');
  }

  /** Phiên Đang phục vụ sang Chờ thanh toán và báo thu ngân (BR-E01). Gọi lại khi đã Chờ thanh toán: chỉ kiểm món. */
  async requestPayment(
    user: AuthUser,
    sessionId: number,
    device?: string,
  ): Promise<CheckoutRequest> {
    const { moved, ...rest } = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const { status } = await this.session.getForBilling(sessionId, tx);
      if (status !== 'SERVING' && status !== 'AWAITING_PAYMENT')
        throw conflict(
          'SESSION_NOT_BILLABLE',
          'Phiên đã thanh toán hoặc đã đóng',
        );
      const moved = status === 'SERVING';
      if (moved) {
        await this.session.markAwaitingPayment(sessionId, tx);
        await this.audit.record(
          {
            action: 'PAYMENT_REQUESTED',
            actorId: user.id,
            device,
            target: `session:${sessionId}`,
            before: { status },
            after: { status: 'AWAITING_PAYMENT' },
          },
          tx,
        );
      }
      return {
        moved,
        unserved: await this.session.getUnservedLines(sessionId, tx),
        itemsChecked: await this.session.isItemsChecked(sessionId, tx),
      };
    });
    if (moved)
      this.notifier.notifyRole('THU_NGAN', {
        type: 'session.awaiting_payment',
        sessionId,
      });
    return { sessionId, ...rest };
  }

  /** UC-E01 bước 9: đếm và ghi nhật ký trước khi trình duyệt in; phiếu đã hết hiệu lực thì không cho in (BR-E05, BR-G05). */
  recordPrebillPrint(
    user: AuthUser,
    sessionId: number,
    seen: { lineVersion: number; amountDue: number; paid: number },
    device?: string,
  ): Promise<{ printNo: number }> {
    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const snap = await this.session.getForBilling(sessionId, tx);
      if (
        snap.status !== 'AWAITING_PAYMENT' ||
        snap.lineVersion !== seen.lineVersion
      )
        throw conflict(
          'PREBILL_STALE',
          'Món của bàn vừa thay đổi, phiếu tạm tính này không còn dùng được',
        );
      // Giảm giá, thu một phần hay đồ trả đang chờ không đổi lineVersion nên phải tính lại số tiền trên phiếu.
      const { amountDue, paid } = await this.invoices.prebillIn(sessionId, tx);
      if (amountDue !== seen.amountDue || paid !== seen.paid)
        throw conflict(
          'PREBILL_AMOUNT_CHANGED',
          'Máy khác vừa thu tiền hoặc đổi giảm giá, xem lại số tiền rồi in',
        );
      const printNo = await this.session.countPrebillPrint(sessionId, tx);
      await this.audit.record(
        {
          action: 'PREBILL_PRINTED',
          actorId: user.id,
          device,
          target: `session:${sessionId}`,
          after: { printNo },
        },
        tx,
      );
      return { printNo };
    });
  }
}
