import { Inject, Injectable } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import { coverage, uncoveredLines } from './invoice-math.js';
import { InvoiceRepository } from './invoice.repository.js';
import { conflict, InvoiceService } from './invoice.service.js';
import { PaymentRepository } from './payment.repository.js';
import { SESSION_BILLING, type SessionBilling } from './ports.js';

export interface MovedInvoices {
  invoiceCount: number;
  invoiceCodes: string[];
  paidAmount: number;
}

// Phần hóa đơn và khoản đã trả khi gộp phiên (UC-D02 A1, BR-D05, BR-D06). Chỉ chạm bảng của module payment.
@Injectable()
export class InvoiceMergeService {
  constructor(
    private readonly invoices: InvoiceRepository,
    private readonly payments: PaymentRepository,
    private readonly invoiceService: InvoiceService,
    @Inject(SESSION_BILLING) private readonly billing: SessionBilling,
  ) {}

  /** BR-D06: không gộp phiên còn hóa đơn thanh toán dở hoặc chuyển khoản chờ xác nhận. */
  async assertMergeable(sessionIds: number[], tx: DbTx): Promise<void> {
    // shortcut: chặn cả hóa đơn Mở chưa có giao dịch (BR-D06 chỉ nói thanh toán dở) vì chuyển hóa đơn Mở
    // sang phiên khác sẽ lệch số phải trả; nâng cấp khi cần gộp phiên đang có tạm tính.
    const blocking = await this.invoices.findBlockingMerge(sessionIds, tx);
    if (blocking) {
      throw conflict(
        'INVOICE_IN_PROGRESS',
        `Phiên còn hóa đơn ${blocking.code} đang thanh toán dở, thu xong rồi gộp`,
      );
    }
    if ((await this.payments.countPendingForSessions(sessionIds, tx)) > 0) {
      throw conflict(
        'TRANSFER_PENDING',
        'Còn giao dịch chuyển khoản chờ xác nhận, xác nhận xong rồi gộp',
      );
    }
  }

  /** BR-D05: số đã thu của phiên bị gộp, tính trước khi chuyển hóa đơn. */
  paidAmount(sessionId: number, tx: DbTx): Promise<number> {
    return this.payments.sumAllocatedBySession(sessionId, tx);
  }

  /** BR-D05: chuyển mọi hóa đơn (kèm giao dịch đã trả) sang phiên còn lại. */
  async moveBySession(fromSessionId: number, intoSessionId: number, tx: DbTx): Promise<MovedInvoices> {
    const paidAmount = await this.paidAmount(fromSessionId, tx);
    const invoices = await this.invoices.findBySession(fromSessionId, tx);
    await this.invoices.moveSession(fromSessionId, intoSessionId, tx);
    return {
      invoiceCount: invoices.length,
      invoiceCodes: invoices.map((i) => i.code),
      paidAmount,
    };
  }

  /** Sau khi gộp: phiên còn lại còn món chưa mang hoặc chưa thuộc hóa đơn Đã thanh toán nào (BR-E14, BR-B01). */
  async hasUnpaidLines(sessionId: number, tx: DbTx): Promise<boolean> {
    // Món chưa mang chưa có thành tiền nên không nằm trong số chưa trả.
    if ((await this.billing.getUnservedLines(sessionId, tx)).length) return true;
    const snap = await this.billing.getForBilling(sessionId, tx);
    const priced = await this.invoiceService.price(snap);
    const paid = (await this.invoices.findBySession(sessionId, tx)).filter((i) => i.status === 'PAID');
    return uncoveredLines(priced.billed, snap.lines, coverage(paid)).length > 0;
  }
}
