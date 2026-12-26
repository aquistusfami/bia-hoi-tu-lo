import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift, type OpenShift } from '../common/current-shift.js';
import { ParamService } from '../common/param.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { InvoiceStatus, Payment } from '../generated/prisma/client.js';
import { BillingCalculator } from './billing-calculator.js';
import {
  conflict,
  InvoiceService,
  type InvoiceView,
  paymentView,
  type PaymentView,
  type Priced,
} from './invoice.service.js';
import { coverage, uncoveredLines } from './invoice-math.js';
import { InvoiceRepository, type InvoiceWithLines } from './invoice.repository.js';
import { PaymentRepository } from './payment.repository.js';
import {
  type BillingSnapshot,
  ROLE_NOTIFIER,
  type RoleNotifier,
  SESSION_BILLING,
  type SessionBilling,
} from './ports.js';
import { type TransferAccountParam, vietQrPayload } from './vietqr.js';

interface Common {
  invoiceVersion: number; // phiên bản hóa đơn client đang xem (BR-E12)
  requestKey: string; // mã chống trùng do PaymentPage sinh mỗi lần ghi (BR-E12)
}
export type RecordPaymentInput = Common &
  (
    | { method: 'CASH'; tendered: number }
    | { method: 'CARD'; amount: number; reference: string }
    | { method: 'BANK_TRANSFER'; amount?: number; reference?: string }
  );

export interface PaymentResult {
  payment: PaymentView;
  invoice: InvoiceView;
  change: number; // tiền thối (tiền mặt)
  qr: { amount: number; content: string } | null; // chuyển khoản Chờ xác nhận: nội dung = mã hóa đơn (BR-E11)
}

/** Ca cần sổ thu: endedAt có khi ca đã chốt, để báo cáo giữ đúng như lúc chốt (BR-F09). */
export interface LedgerShift {
  id: number;
  endedAt?: Date | null;
}

/** Mã QR của một chuyển khoản Chờ xác nhận (BR-E11); demo = true khi P20 còn là tài khoản thử. */
export interface TransferQrView {
  paymentId: number;
  invoiceCode: string;
  amount: number;
  content: string;
  bankBin: string;
  accountNo: string;
  accountName: string;
  demo: boolean;
  payload: string; // chuỗi VietQR, màn thu ngân vẽ thành mã QR
}

/** P08 trong bảng param (prisma/seed.ts). */
interface TransferWaitParam {
  minutes: number;
}

// UC-E02 bước 3–9, A1–A4, A6, A7 (mục 7 nhom-eh-phan-tich-thiet-ke.md). Mỗi thao tác ghi là một giao dịch CSDL.
@Injectable()
export class PaymentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoiceRepository,
    private readonly payments: PaymentRepository,
    private readonly invoiceService: InvoiceService,
    private readonly calc: BillingCalculator,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly params: ParamService,
    @Inject(SESSION_BILLING) private readonly session: SessionBilling,
    @Inject(ROLE_NOTIFIER) private readonly notifier: RoleNotifier,
    // ShiftModule cung cấp toàn cục sau khi #64 merge; trước đó thu tiền trả 503.
    @Optional() private readonly currentShift?: CurrentShift,
  ) { }

  /** POST /invoices/{id}/payments: tiền mặt, thẻ (Thành công ngay), chuyển khoản (Chờ xác nhận). */
  async record(
    user: AuthUser,
    invoiceId: number,
    input: RecordPaymentInput,
    device?: string,
  ): Promise<PaymentResult> {
    // A6: gửi lại cùng mã (bấm hai lần, mất mạng) trả kết quả lần trước, không ghi gì (BR-E12).
    const prior = await this.payments.findByRequestKey(input.requestKey);
    if (prior) return this.replay(prior, invoiceId);
    try {
      return await this.prisma.$transaction((tx) =>
        this.recordTx(user, invoiceId, input, tx, device),
      );
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e;
      // Hai yêu cầu cùng mã chạy song song: UNIQUE(request_key) chặn yêu cầu sau, trả kết quả yêu cầu trước.
      const winner = await this.payments.findByRequestKey(input.requestKey);
      if (winner) return this.replay(winner, invoiceId);
      // Còn lại là UNIQUE(reference): mã giao dịch ngân hàng/POS đã được ghi (BR-E12).
      throw conflict('DUPLICATE_REFERENCE', 'Mã giao dịch này đã được ghi');
    }
  }

  /** POST /payments/{id}/confirm: thu ngân thấy tiền chuyển khoản về (UC-E02 A1.3, BR-E09, BR-E11). */
  async confirmTransfer(
    user: AuthUser,
    paymentId: number,
    received: number,
    device?: string,
  ): Promise<PaymentResult> {
    const out = await this.prisma.$transaction(async (tx) => {
      const shift = await this.requireShift(user.id, tx); // BR-F01
      const p = await this.lockTransfer(paymentId, tx);
      if (p.status === 'SUCCEEDED') return { kind: 'replay' as const, payment: p }; // gửi lại: trả kết quả cũ
      if (p.status === 'FAILED')
        throw conflict('PAYMENT_FAILED', 'Giao dịch đã đánh dấu thất bại');

      let inv = await this.mustInvoice(p.invoiceId, tx);
      const snap = await this.session.getForBilling(inv.sessionId, tx);
      if (inv.status === 'OPEN') await this.invoiceService.requireNoPendingReturns(inv.sessionId, tx); // BR-E02, như lúc thu
      // A7: dòng món đổi mà hóa đơn chưa có giao dịch thành công thì tính lại trước khi phân bổ (BR-E05).
      if (inv.status === 'OPEN' && inv.basedOnLineVersion !== snap.lineVersion)
        inv = await this.invoiceService.refresh(user, inv, snap, tx, true);

      const priced = await this.invoiceService.price(snap);
      const { amountDue } = this.invoiceService.amountDue(inv, snap, priced);
      const paid = await this.payments.sumAllocated(inv.id, tx);
      // Hóa đơn đã đủ (thu bằng cách khác trong lúc chờ) thì cả khoản là phần dư Chờ hoàn.
      const alloc = this.calc.allocate(received, Math.max(0, amountDue - paid));
      const now = this.clock.now();
      // BR-F09: ca tạo đã chốt thì tiền tính vào ca người xác nhận như một điều chỉnh, bản chốt ca tạo không đổi.
      // Ca tạo còn Mở (quản ca hay thu ngân khác xác nhận hộ) thì vẫn tính cho ca tạo, để không lọt khỏi bản chốt nào.
      const settledShiftId =
        shift.id !== p.shiftId && !(await this.currentShift!.isOpen(p.shiftId, tx)) ? shift.id : null;
      const payment = await this.payments.markSucceeded(p.id, received, alloc, now, settledShiftId, tx);
      await this.invoices.bumpVersion(inv.id, tx);
      if (inv.status !== 'PAID')
        await this.finalize(inv, amountDue, paid + alloc.allocated, now, snap, priced, tx);
      await this.audit.record(
        {
          action: 'TRANSFER_CONFIRMED',
          actorId: user.id,
          device,
          target: `payment:${p.id}`,
          before: { status: p.status, amount: p.amount },
          after: {
            status: payment.status,
            amount: received,
            allocatedAmount: alloc.allocated,
            excessAmount: alloc.excess,
            invoiceId: inv.id,
            shiftId: p.shiftId,
            settledShiftId,
          },
        },
        tx,
      );
      return {
        kind: 'done' as const,
        result: await this.result(payment, inv.id, snap, priced, tx),
        excess: alloc.excess,
        code: inv.code,
      };
    });

    if (out.kind === 'replay') return this.replay(out.payment);
    if (out.excess > 0)
      // BR-E09: phần chuyển khoản dư Chờ hoàn, báo quản ca.
      this.notifier.notifyRole('QUAN_CA', {
        type: 'TRANSFER_EXCESS',
        paymentId: paymentId,
        invoiceCode: out.code,
        excess: out.excess,
      });
    return out.result;
  }

  /** POST /payments/{id}/fail: khách đổi phương thức (UC-E02 A1.4). */
  async markFailed(
    user: AuthUser,
    paymentId: number,
    device?: string,
  ): Promise<PaymentResult> {
    return this.prisma.$transaction(async (tx) => {
      await this.requireShift(user.id, tx); // BR-F01
      const p = await this.lockTransfer(paymentId, tx);
      if (p.status === 'SUCCEEDED')
        throw conflict('PAYMENT_SUCCEEDED', 'Giao dịch đã thành công, không đánh dấu thất bại được');
      let payment = p;
      if (p.status === 'PENDING') {
        payment = await this.payments.markFailed(p.id, this.clock.now(), tx);
        await this.audit.record(
          {
            action: 'TRANSFER_FAILED',
            actorId: user.id,
            device,
            target: `payment:${p.id}`,
            before: { status: 'PENDING' },
            after: { status: 'FAILED' },
          },
          tx,
        );
      }
      const inv = await this.mustInvoice(p.invoiceId, tx);
      const snap = await this.session.getForBilling(inv.sessionId, tx);
      return this.result(payment, inv.id, snap, await this.invoiceService.price(snap), tx);
    });
  }

  /**
   * BR-E11: chuyển khoản Chờ xác nhận quá P08 thì báo quản ca. Gọi định kỳ mỗi phút
   * (OverdueTransferJob). Trả số giao dịch đã báo.
   */
  async flagOverdueTransfers(): Promise<number> {
    const { minutes } = await this.params.get<TransferWaitParam>('P08');
    const cutoff = new Date(this.clock.now().getTime() - minutes * 60_000);
    const overdue = await this.payments.findPendingBefore(cutoff);
    for (const p of overdue)
      this.notifier.notifyRole('QUAN_CA', {
        type: 'TRANSFER_OVERDUE',
        paymentId: p.id,
        invoiceId: p.invoiceId,
        amount: p.amount,
        since: p.paidAt.toISOString(),
      });
    return overdue.length;
  }

  private async recordTx(
    user: AuthUser,
    invoiceId: number,
    input: RecordPaymentInput,
    tx: DbTx,
    device?: string,
  ): Promise<PaymentResult> {
    // BR-F01, BR-F06: người thu phải đang trong ca; giao dịch gắn ca đó.
    const shift = await this.requireShift(user.id, tx);
    const inv = await this.mustInvoice(invoiceId, tx);
    if (inv.status === 'PAID')
      throw conflict('INVOICE_PAID', 'Hóa đơn đã thanh toán, không thu thêm'); // BR-E15
    if (inv.status === 'WRITTEN_OFF')
      throw conflict('INVOICE_WRITTEN_OFF', 'Hóa đơn đã chuyển Thất thu, không nhận giao dịch mới'); // BR-E16
    // A6, BR-E12: khóa lạc quan.
    if (!(await this.invoices.claimVersion(inv.id, input.invoiceVersion, tx)))
      throw conflict('INVOICE_CHANGED', 'Hóa đơn vừa được thu ngân khác cập nhật, tải lại hóa đơn');
    const snap = await this.session.getForBilling(inv.sessionId, tx);
    // A7, BR-E05: chỉ hóa đơn chưa có giao dịch thành công mới kiểm lineVersion; đã Trả một phần
    // thì thu tiếp theo dòng món đã chốt của hóa đơn (BR-B01, #67).
    if (inv.status === 'OPEN' && inv.basedOnLineVersion !== snap.lineVersion)
      throw conflict('LINES_CHANGED', 'Dòng món của phiên vừa thay đổi, mở lại hóa đơn để tính lại');
    // BR-E02: đồ trả chưa chốt mà thu thì khách trả tiền cả phần đã trả, quầy bia cũng không xác nhận được nữa.
    if (inv.status === 'OPEN') await this.invoiceService.requireNoPendingReturns(inv.sessionId, tx);

    const priced = await this.invoiceService.price(snap);
    const { amountDue } = this.invoiceService.amountDue(inv, snap, priced);
    const paid = await this.payments.sumAllocated(inv.id, tx);
    const remaining = amountDue - paid;
    if (remaining <= 0)
      throw conflict('NOTHING_DUE', 'Hóa đơn không còn số phải trả');

    const now = this.clock.now();
    const base = {
      invoiceId: inv.id,
      shiftId: shift.id,
      method: input.method,
      requestKey: input.requestKey,
      paidAt: now,
    };
    let payment: Payment;
    let change = 0;
    switch (input.method) {
      case 'CASH': {
        // BR-E08, BR-E09: phân bổ = min(khách đưa, còn phải trả); thiếu thì ghi như một phần (A3).
        const allocated = Math.min(input.tendered, remaining);
        change = input.tendered - allocated;
        payment = await this.payments.create(
          {
            ...base,
            status: 'SUCCEEDED',
            amount: allocated,
            allocatedAmount: allocated,
            tenderedAmount: input.tendered,
            changeAmount: change,
          },
          tx,
        );
        break;
      }
      case 'CARD': {
        // A2: quẹt đúng số tiền trên POS, không có tiền thối; không lưu số thẻ (BR-G08).
        if (input.amount > remaining)
          throw new BadRequestException('Số tiền thẻ vượt còn phải trả');
        payment = await this.payments.create(
          {
            ...base,
            status: 'SUCCEEDED',
            amount: input.amount,
            allocatedAmount: input.amount,
            reference: input.reference,
          },
          tx,
        );
        break;
      }
      case 'BANK_TRANSFER': {
        // A1.1: số tiền trên QR mặc định bằng còn phải trả.
        const amount = input.amount ?? remaining;
        if (amount > remaining)
          throw new BadRequestException('Số tiền chuyển khoản vượt còn phải trả');
        // Chờ xác nhận: chưa tính vào số đã thu (A4) vì mọi tổng chỉ cộng giao dịch SUCCEEDED.
        // allocatedAmount ghi tạm bằng amount để thỏa CHECK payment_amount_check
        // (allocated + excess = amount); khi xác nhận ghi lại theo số thực nhận.
        payment = await this.payments.create(
          {
            ...base,
            status: 'PENDING',
            amount,
            allocatedAmount: amount,
            reference: input.reference ?? null,
          },
          tx,
        );
        break;
      }
    }

    if (payment.status === 'SUCCEEDED')
      await this.finalize(inv, amountDue, paid + payment.allocatedAmount, now, snap, priced, tx);
    await this.audit.record(
      {
        action: payment.status === 'PENDING' ? 'TRANSFER_CREATED' : 'PAYMENT_RECORDED',
        actorId: user.id,
        device,
        target: `payment:${payment.id}`,
        after: {
          invoiceId: inv.id,
          method: payment.method,
          status: payment.status,
          amount: payment.amount,
          tenderedAmount: payment.tenderedAmount,
          changeAmount: payment.changeAmount,
          shiftId: shift.id,
        },
      },
      tx,
    );
    return this.result(payment, inv.id, snap, priced, tx);
  }

  /** Thông báo 27–34: đủ thì Đã thanh toán, chốt issuedAt (BR-H02) và có thể chuyển phiên (BR-E14). */
  async finalize(
    inv: InvoiceWithLines,
    amountDue: number,
    allocatedTotal: number,
    now: Date,
    snap: BillingSnapshot,
    priced: Priced,
    tx: DbTx,
  ): Promise<InvoiceStatus> {
    const status = this.calc.statusFor(allocatedTotal, amountDue);
    if (status === 'PAID') {
      await this.invoiceService.freezeLines(inv, snap, priced, tx); // BR-E15, BR-G09 (#120)
      await this.invoices.setStatus(inv.id, 'PAID', now, tx);
      if (await this.sessionSettled(inv.sessionId, snap, priced, tx))
        await this.session.markPaid(inv.sessionId, tx);
    } else if (status !== inv.status) {
      await this.invoices.setStatus(inv.id, status, null, tx);
    }
    return status;
  }

  /**
   * BR-E14: phiên chỉ sang Đã thanh toán khi mọi hóa đơn đã thanh toán và không còn món nào chưa tính tiền.
   * Khách gọi thêm sau khi đã lập hóa đơn (BR-B01): món gọi thêm chưa thuộc hóa đơn nào, hoặc chưa phục vụ
   * (BR-E01), thì phiên giữ nguyên để lập hóa đơn mới; không thì phiên đóng được mà món đó mất tiền (BR-E16).
   */
  private async sessionSettled(
    sessionId: number,
    snap: BillingSnapshot,
    priced: Priced,
    tx: DbTx,
  ): Promise<boolean> {
    if (!(await this.invoices.allPaidForSession(sessionId, tx))) return false;
    const all = await this.invoices.findBySession(sessionId, tx);
    if (uncoveredLines(priced.billed, snap.lines, coverage(all)).length) return false;
    return (await this.session.getUnservedLines(sessionId, tx)).length === 0;
  }

  private async result(
    payment: Payment,
    invoiceId: number,
    snap: BillingSnapshot,
    priced: Priced,
    tx: DbTx,
  ): Promise<PaymentResult> {
    const inv = await this.mustInvoice(invoiceId, tx);
    return {
      payment: paymentView(payment),
      invoice: await this.invoiceService.buildView(inv, snap, priced, tx),
      change: payment.changeAmount ?? 0,
      qr:
        payment.status === 'PENDING'
          ? { amount: payment.amount, content: inv.code }
          : null,
    };
  }

  /**
   * Cho module shift (UC-F03): số thu theo sổ từng phương thức của ca (BR-F06) và các mục báo cáo chốt ca (BR-F08):
   * chuyển khoản còn Chờ xác nhận, phần dư Chờ hoàn / Đã hoàn, hóa đơn có giảm giá thu trong ca, chuyển khoản ca khác
   * xác nhận trong ca (điều chỉnh, BR-F09). Chỉ đọc.
   */
  async getShiftLedger(shift: LedgerShift, tx?: DbTx) {
    const rows = await this.payments.findForShiftLedger(shift.id, tx);
    // BR-F09: tiền tính vào ca ghi nhận (settledShiftId, mặc định ca tạo), nên khoản xác nhận sau khi chốt
    // không làm đổi sổ thu của ca đã chốt.
    const counted = rows.filter((p) => p.status === 'SUCCEEDED' && (p.settledShiftId ?? p.shiftId) === shift.id);
    const byMethod = { CASH: 0, BANK_TRANSFER: 0, CARD: 0 };
    for (const p of counted) byMethod[p.method] += p.amount;
    const discounts = new Map<number, { invoiceCode: string; amount: number; reason: string | null }>();
    for (const p of rows)
      if (p.invoice.discountAmount > 0)
        discounts.set(p.invoice.id, { invoiceCode: p.invoice.code, amount: p.invoice.discountAmount, reason: p.invoice.discountReason });
    // Ca đã chốt: chuyển khoản còn Chờ xác nhận tại lúc chốt, kể cả khoản đã xác nhận hay thất bại sau đó (BR-F08, BR-F09).
    const pendingAtClose = (p: (typeof rows)[number]) =>
      p.status === 'PENDING' || (shift.endedAt != null && p.resolvedAt != null && p.resolvedAt > shift.endedAt);
    return {
      byMethod,
      pendingTransfers: rows
        .filter((p) => p.shiftId === shift.id && pendingAtClose(p))
        .map((p) => ({ paymentId: p.id, invoiceCode: p.invoice.code, amount: p.amount, paidAt: p.paidAt })),
      // BR-F09: chuyển khoản của ca khác xác nhận trong ca này, ghi như điều chỉnh.
      lateTransfers: counted
        .filter((p) => p.shiftId !== shift.id)
        .map((p) => ({ paymentId: p.id, invoiceCode: p.invoice.code, amount: p.amount, fromShiftId: p.shiftId, confirmedAt: p.resolvedAt })),
      excess: counted
        .filter((p) => p.excessStatus)
        .map((p) => ({ paymentId: p.id, invoiceCode: p.invoice.code, amount: p.excessAmount, status: p.excessStatus!, refundRef: p.excessRefundRef })),
      discounts: [...discounts.values()],
    };
  }

  /** UC-E02 A1.1 (BR-E11): mã QR cho chuyển khoản Chờ xác nhận, ghi sẵn số tiền và nội dung là mã hóa đơn, tài khoản theo P20. Chỉ đọc. */
  async transferQr(paymentId: number): Promise<TransferQrView> {
    const p = await this.payments.findById(paymentId);
    if (!p) throw new NotFoundException('Không tìm thấy giao dịch');
    if (p.method !== 'BANK_TRANSFER')
      throw conflict('NOT_TRANSFER', 'Chỉ giao dịch chuyển khoản mới có mã QR');
    if (p.status !== 'PENDING')
      throw conflict('TRANSFER_NOT_PENDING', 'Giao dịch đã xác nhận hoặc thất bại, không cần mã QR');
    const inv = await this.invoices.findById(p.invoiceId);
    if (!inv) throw new NotFoundException('Không tìm thấy hóa đơn');
    const account = await this.params.get<TransferAccountParam>('P20');
    let payload: string;
    try {
      payload = vietQrPayload({ bankBin: account.bankBin, accountNo: account.accountNo, amount: p.amount, content: inv.code });
    } catch (e) {
      throw new BadRequestException(`Không sinh được mã QR, kiểm tra tham số P20: ${(e as Error).message}`);
    }
    return {
      paymentId: p.id,
      invoiceCode: inv.code,
      amount: p.amount,
      content: inv.code,
      bankBin: account.bankBin,
      accountNo: account.accountNo,
      accountName: account.accountName,
      demo: account.demo,
      payload,
    };
  }

  private async replay(p: Payment, invoiceId?: number): Promise<PaymentResult> {
    if (invoiceId != null && p.invoiceId !== invoiceId)
      throw conflict('REQUEST_KEY_REUSED', 'Mã chống trùng đã dùng cho hóa đơn khác');
    return this.prisma.$transaction(async (tx) => {
      const inv = await this.mustInvoice(p.invoiceId, tx);
      const snap = await this.session.getForBilling(inv.sessionId, tx);
      return this.result(p, inv.id, snap, await this.invoiceService.price(snap), tx);
    });
  }

  private async lockTransfer(paymentId: number, tx: DbTx): Promise<Payment> {
    const p = await this.payments.findByIdForUpdate(paymentId, tx);
    if (!p) throw new NotFoundException('Không tìm thấy giao dịch');
    if (p.method !== 'BANK_TRANSFER')
      throw conflict('NOT_TRANSFER', 'Chỉ giao dịch chuyển khoản mới cần xác nhận');
    return p;
  }

  private async mustInvoice(id: number, tx: DbTx): Promise<InvoiceWithLines> {
    const inv = await this.invoices.findById(id, tx);
    if (!inv) throw new NotFoundException('Không tìm thấy hóa đơn');
    return inv;
  }

  pendingExcess() {
    return this.payments.pendingExcess();
  }

  // BR-E09: chỉ ghi nhận hoàn ngoài hệ thống. Điều kiện cập nhật chặn hai máy cùng xác nhận.
  refundExcess(user: AuthUser, id: number, input: { refundRef: string; reason: string }, device?: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.requireShift(user.id, tx);
      const payment = await this.payments.markRefunded(id, input, tx);
      if (!payment) throw conflict('NO_PENDING_EXCESS', 'Giao dịch không còn khoản dư chờ hoàn. Vui lòng tải lại.');
      await this.audit.record({
        action: 'EXCESS_REFUNDED', actorId: user.id, target: `payment:${id}`, device,
        before: { excessStatus: 'AWAITING_REFUND' },
        after: { excessStatus: 'REFUNDED', excessAmount: payment.excessAmount, refundRef: input.refundRef },
        reason: input.reason,
      }, tx);
      return payment;
    });
  }

  private requireShift(staffId: number, tx: DbTx): Promise<OpenShift> {
    if (!this.currentShift)
      throw new ServiceUnavailableException('Chưa ghép module Ca (CurrentShift, #64)');
    return this.currentShift.require(staffId, tx);
  }
}
