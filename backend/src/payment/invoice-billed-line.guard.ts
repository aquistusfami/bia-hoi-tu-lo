import { Injectable } from '@nestjs/common';
import { BilledLineGuard, type DiscardedInvoice } from '../common/billed-line.guard.js';
import type { DbTx } from '../common/prisma.service.js';
import { InvoiceRepository } from './invoice.repository.js';

// BR-E08: dòng món thuộc hóa đơn đã có giao dịch thành công thì không hủy, không miễn tiền được nữa
// (cần bớt cho khách thì dùng giảm giá, BR-E13). session gọi qua BilledLineGuard, không đọc bảng invoice.
@Injectable()
export class InvoiceBilledLineGuard extends BilledLineGuard {
  constructor(private readonly invoices: InvoiceRepository) {
    super();
  }

  lockedLineIds(orderLineIds: number[], tx?: DbTx): Promise<number[]> {
    return this.invoices.findBilledLineIds(orderLineIds, tx);
  }

  hasPaymentActivity(sessionId: number, tx?: DbTx): Promise<boolean> {
    return this.invoices.hasPaymentActivity(sessionId, tx);
  }

  discardUnpaid(sessionId: number, tx: DbTx): Promise<DiscardedInvoice[]> {
    return this.invoices.discardUnpaid(sessionId, tx);
  }
}
