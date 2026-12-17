import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CredentialsService } from '../auth/credentials.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { ParamService } from '../common/param.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { BillingCalculator } from './billing-calculator.js';
import { InvoiceRepository, type InvoiceWithLines } from './invoice.repository.js';
import {
  conflict,
  InvoiceService,
  type InvoiceView,
  isShare,
} from './invoice.service.js';
import { PaymentRepository } from './payment.repository.js';
import { SESSION_BILLING, type SessionBilling } from './ports.js';

export interface DiscountInput {
  invoiceVersion: number;
  mode: 'PERCENT' | 'AMOUNT';
  value: number; // phần trăm hoặc số tiền đồng
  reason: string; // BR-E13: mọi giảm giá ghi lý do
  supervisorId?: number; // UC-G04: chỉ khi vượt P05 và người thao tác không phải quản ca
  pin?: string;
}

export interface RemoveDiscountInput {
  invoiceVersion: number;
  reason?: string;
}

/** P05: mức giảm thu ngân được tự áp (docs/02). */
export interface DiscountLimit {
  maxPercent: number;
  maxAmount: number;
}

/**
 * UC-E04 (BR-E13): giảm giá hóa đơn Mở. Trong P05 thu ngân tự áp; vượt P05 cần quản ca duyệt bằng PIN (UC-G04)
 * hoặc chính quản ca thao tác. Giảm giá là giảm của quán, không phải giảm thuế: thuế tính trên thành tiền sau
 * giảm (BR-H03, BR-H05). Mọi thay đổi ghi nhật ký trước/sau kèm lý do, người duyệt (BR-G05).
 */
@Injectable()
export class DiscountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoiceRepository,
    private readonly payments: PaymentRepository,
    private readonly invoiceService: InvoiceService,
    private readonly calc: BillingCalculator,
    private readonly params: ParamService,
    private readonly credentials: CredentialsService,
    private readonly audit: AuditService,
    private readonly currentShift: CurrentShift,
    @Inject(SESSION_BILLING) private readonly session: SessionBilling,
  ) {}

  /** P05 cho màn hình thu ngân: biết khi nào phải chọn quản ca và nhập PIN. */
  limit(): Promise<DiscountLimit> {
    return this.params.get<DiscountLimit>('P05');
  }

  async apply(
    user: AuthUser,
    invoiceId: number,
    input: DiscountInput,
    device?: string,
  ): Promise<InvoiceView> {
    // A2, BR-E13: lý do bắt buộc, kiểm cả ở service vì client có thể gọi thẳng API.
    const reason = input.reason?.trim();
    if (!reason)
      throw new BadRequestException({
        code: 'DISCOUNT_REASON_REQUIRED',
        message: 'Nhập lý do giảm giá',
      });

    // Kiểm PIN ngoài giao dịch để lần sai vẫn được lưu (BR-G04); cần biết trước mức giảm có vượt P05 không.
    const pre = await this.measure(invoiceId, input, this.prisma);
    let approver: AuthUser | null = null;
    if (pre.overLimit) {
      if (user.role === 'QUAN_CA') approver = user; // A1: quản ca tự thao tác, không cần PIN
      else {
        if (input.supervisorId == null || !input.pin)
          throw conflict(
            'DISCOUNT_APPROVAL_REQUIRED',
            'Giảm giá vượt mức thu ngân được tự áp; cần quản ca duyệt bằng PIN (A1)',
          );
        approver = await this.credentials.verifySupervisorPin(
          input.supervisorId,
          input.pin,
          `invoice:${invoiceId}:discount`,
          device,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const inv = await this.invoices.findById(invoiceId, tx);
      if (!inv) throw new NotFoundException('Không tìm thấy hóa đơn');
      await this.editable(inv, tx);
      // BR-E12: hóa đơn phải đúng bản thu ngân đang xem.
      if (!(await this.invoices.claimVersion(inv.id, input.invoiceVersion, tx)))
        throw conflict(
          'INVOICE_CHANGED',
          'Hóa đơn vừa được cập nhật, tải lại rồi thao tác lại',
        );
      const snap = await this.session.getForBilling(inv.sessionId, tx);
      if (inv.basedOnLineVersion !== snap.lineVersion)
        throw conflict(
          'LINES_CHANGED',
          'Dòng món vừa đổi, tải lại hóa đơn rồi giảm giá (BR-E05)',
        );
      await this.invoiceService.requireAllServed(inv.sessionId, tx);
      await this.invoiceService.requireNoPendingReturns(inv.sessionId, tx);
      const priced = await this.invoiceService.price(snap);
      const { billed } = this.invoiceService.amountDue(inv, snap, priced);
      // BR-E06: thành tiền trước giảm của hóa đơn; chia đều / theo số tiền thì là số đã chốt (BR-E07).
      const gross = isShare(inv)
        ? (inv.assignedAmount ?? 0)
        : this.calc.subtotal(billed);
      const amount = this.amountOf(gross, input);
      const limit = await this.params.get<DiscountLimit>('P05');
      const overLimit = this.isOverLimit(gross, amount, limit);
      if (overLimit && !approver)
        throw conflict(
          'DISCOUNT_APPROVAL_REQUIRED',
          'Giảm giá vượt mức thu ngân được tự áp; cần quản ca duyệt bằng PIN (A1)',
        );

      const updated = await this.invoices.setDiscount(
        inv.id,
        {
          amount,
          reason,
          approvedById: overLimit ? approver!.id : null, // BR-G04: người duyệt ghi riêng người thực hiện
        },
        tx,
      );
      await this.audit.record(
        {
          action: 'INVOICE_DISCOUNTED',
          actorId: user.id,
          approverId: overLimit ? approver!.id : undefined,
          device,
          target: `invoice:${inv.id}`,
          reason,
          before: {
            discountAmount: inv.discountAmount,
            amountDue: Math.max(0, gross - inv.discountAmount),
          },
          after: {
            discountAmount: amount,
            discountReason: reason,
            amountDue: Math.max(0, gross - amount),
            approvedById: updated.discountApprovedById,
          },
        },
        tx,
      );
      return this.invoiceService.buildView(updated, snap, priced, tx);
    });
  }

  /** UC-E04 A4: bỏ giảm giá trên hóa đơn còn Mở, tính lại số phải trả và ghi nhật ký. */
  async remove(
    user: AuthUser,
    invoiceId: number,
    input: RemoveDiscountInput,
    device?: string,
  ): Promise<InvoiceView> {
    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const inv = await this.invoices.findById(invoiceId, tx);
      if (!inv) throw new NotFoundException('Không tìm thấy hóa đơn');
      await this.editable(inv, tx);
      if (!(await this.invoices.claimVersion(inv.id, input.invoiceVersion, tx)))
        throw conflict(
          'INVOICE_CHANGED',
          'Hóa đơn vừa được cập nhật, tải lại rồi thao tác lại',
        );
      if (inv.discountAmount <= 0)
        throw conflict('NO_DISCOUNT', 'Hóa đơn không có giảm giá để bỏ');
      const snap = await this.session.getForBilling(inv.sessionId, tx);
      const priced = await this.invoiceService.price(snap);
      const updated = await this.invoices.setDiscount(
        inv.id,
        { amount: 0, reason: null, approvedById: null },
        tx,
      );
      await this.audit.record(
        {
          action: 'INVOICE_DISCOUNT_REMOVED',
          actorId: user.id,
          device,
          target: `invoice:${inv.id}`,
          reason: input.reason?.trim() || undefined,
          before: {
            discountAmount: inv.discountAmount,
            discountReason: inv.discountReason,
            approvedById: inv.discountApprovedById,
          },
          after: { discountAmount: 0 },
        },
        tx,
      );
      return this.invoiceService.buildView(updated, snap, priced, tx);
    });
  }

  /** UC-E04 A3, BR-E08, BR-E15: chỉ hóa đơn Mở chưa có giao dịch thành công hay chờ xác nhận. */
  private async editable(inv: InvoiceWithLines, tx: DbTx): Promise<void> {
    if (inv.status !== 'OPEN')
      throw conflict(
        'INVOICE_HAS_PAYMENT',
        `Hóa đơn ${inv.code} đã thu tiền, không giảm giá được; bớt cho khách trước khi thu (BR-E08)`,
      );
    const ps = await this.payments.findByInvoice(inv.id, tx);
    if (ps.some((p) => p.status !== 'FAILED'))
      throw conflict(
        'INVOICE_HAS_PAYMENT',
        `Hóa đơn ${inv.code} có giao dịch chờ xác nhận hoặc đã thu, không giảm giá được (A3)`,
      );
  }

  /** Ngoài giao dịch: số giảm quy ra tiền và có vượt P05 không, để quyết định xin PIN quản ca. */
  private async measure(invoiceId: number, input: DiscountInput, tx: DbTx) {
    const inv = await this.invoices.findById(invoiceId, tx);
    if (!inv) throw new NotFoundException('Không tìm thấy hóa đơn');
    const snap = await this.session.getForBilling(inv.sessionId, tx);
    const priced = await this.invoiceService.price(snap);
    const { billed } = this.invoiceService.amountDue(inv, snap, priced);
    const gross = isShare(inv)
      ? (inv.assignedAmount ?? 0)
      : this.calc.subtotal(billed);
    const amount = this.amountOf(gross, input);
    const limit = await this.params.get<DiscountLimit>('P05');
    return { amount, overLimit: this.isOverLimit(gross, amount, limit) };
  }

  /** Quy % hoặc số tiền ra đồng; A3: phải > 0 và không vượt số phải trả trước giảm. */
  private amountOf(gross: number, input: DiscountInput): number {
    // % làm tròn xuống: làm tròn lên thì đúng 5% của tổng lẻ (10.010đ → 501đ) lại vượt P05 và đòi PIN.
    const amount =
      input.mode === 'PERCENT'
        ? Math.floor((gross * input.value) / 100)
        : input.value;
    if (!Number.isInteger(amount) || amount <= 0)
      throw new BadRequestException({
        code: 'INVALID_DISCOUNT',
        message: 'Số giảm phải lớn hơn 0',
      });
    if (amount > gross)
      throw new BadRequestException({
        code: 'INVALID_DISCOUNT',
        message: `Số giảm ${amount}đ vượt số phải trả ${gross}đ`,
      });
    return amount;
  }

  /** P05: thu ngân tự áp khi vừa ≤ maxPercent% vừa ≤ maxAmount. */
  private isOverLimit(
    gross: number,
    amount: number,
    limit: DiscountLimit,
  ): boolean {
    return (
      amount * 100 > gross * limit.maxPercent || amount > limit.maxAmount
    );
  }
}
