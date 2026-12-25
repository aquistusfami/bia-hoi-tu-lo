import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { InvoiceMergeService } from './invoice-merge.service.js';
import type { InvoiceRepository } from './invoice.repository.js';
import type { InvoiceService } from './invoice.service.js';
import type { PaymentRepository } from './payment.repository.js';
import type { SessionBilling } from './ports.js';

const tx = {} as Prisma.TransactionClient;

function setup() {
  const invoices = {
    findBlockingMerge: vi.fn().mockResolvedValue(null),
    findBySession: vi.fn().mockResolvedValue([]),
    moveSession: vi.fn().mockResolvedValue(0),
  };
  const payments = {
    countPendingForSessions: vi.fn().mockResolvedValue(0),
    sumAllocatedBySession: vi.fn().mockResolvedValue(0),
  };
  const invoiceService = { price: vi.fn() };
  const billing = { getForBilling: vi.fn(), getUnservedLines: vi.fn().mockResolvedValue([]) };
  const service = new InvoiceMergeService(
    invoices as unknown as InvoiceRepository,
    payments as unknown as PaymentRepository,
    invoiceService as unknown as InvoiceService,
    billing as unknown as SessionBilling,
  );
  return { service, invoices, payments, invoiceService, billing };
}

describe('InvoiceMergeService.assertMergeable (BR-D06)', () => {
  it('không có hóa đơn thanh toán dở, không có chuyển khoản chờ: cho gộp', async () => {
    const { service, payments } = setup();
    await expect(service.assertMergeable([5, 9], tx)).resolves.toBeUndefined();
    expect(payments.countPendingForSessions).toHaveBeenCalledWith([5, 9], tx);
  });

  it('còn hóa đơn Mở hoặc Trả một phần: từ chối (A3)', async () => {
    const { service, invoices } = setup();
    invoices.findBlockingMerge.mockResolvedValue({ code: 'HD9N1', status: 'PARTIALLY_PAID' });

    const err = await service.assertMergeable([5, 9], tx).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect((err as ConflictException).getResponse()).toMatchObject({ code: 'INVOICE_IN_PROGRESS' });
  });

  it('còn giao dịch chuyển khoản chờ xác nhận: từ chối (A3)', async () => {
    const { service, payments } = setup();
    payments.countPendingForSessions.mockResolvedValue(1);

    const err = await service.assertMergeable([5, 9], tx).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect((err as ConflictException).getResponse()).toMatchObject({ code: 'TRANSFER_PENDING' });
  });
});

describe('InvoiceMergeService.moveBySession (BR-D05)', () => {
  it('chuyển hóa đơn sang phiên còn lại, trả số hóa đơn, mã và số đã trả của phiên bị gộp', async () => {
    const { service, invoices, payments } = setup();
    payments.sumAllocatedBySession.mockResolvedValue(150_000);
    invoices.findBySession.mockResolvedValue([{ code: 'HD9N1' }, { code: 'HD9N2' }]);
    invoices.moveSession.mockResolvedValue(2);

    await expect(service.moveBySession(9, 5, tx)).resolves.toEqual({
      invoiceCount: 2,
      invoiceCodes: ['HD9N1', 'HD9N2'],
      paidAmount: 150_000,
    });
    expect(invoices.moveSession).toHaveBeenCalledWith(9, 5, tx);
  });
});

describe('InvoiceMergeService.hasUnpaidLines (BR-E14, BR-B01)', () => {
  const snap = {
    status: 'PAID',
    lineVersion: 2,
    lines: [{ orderLineId: 1, saleUnitId: 10, unitPrice: 10_000, qtyServed: 2, qtyReturned: 0, qtyWaived: 0, bottlesReturned: 0 }],
  };
  const billed = [{ orderLineId: 1, quantity: 2, amount: 20_000 }];

  it('còn phần số lượng chưa thuộc hóa đơn Đã thanh toán: còn dòng chưa trả', async () => {
    const { service, invoices, invoiceService, billing } = setup();
    billing.getForBilling.mockResolvedValue(snap);
    invoiceService.price.mockResolvedValue({ billed, units: new Map() });
    invoices.findBySession.mockResolvedValue([
      { status: 'PAID', lines: [{ orderLineId: 1, quantity: 1 }] },
    ]);

    await expect(service.hasUnpaidLines(5, tx)).resolves.toBe(true);
  });

  it('mọi dòng đã thuộc hóa đơn Đã thanh toán: không còn dòng chưa trả', async () => {
    const { service, invoices, invoiceService, billing } = setup();
    billing.getForBilling.mockResolvedValue(snap);
    invoiceService.price.mockResolvedValue({ billed, units: new Map() });
    invoices.findBySession.mockResolvedValue([
      { status: 'PAID', lines: [{ orderLineId: 1, quantity: 2 }] },
    ]);

    await expect(service.hasUnpaidLines(5, tx)).resolves.toBe(false);
  });

  it('còn món chưa mang: phiên phải quay lại Đang phục vụ dù chưa có gì để tính tiền', async () => {
    const { service, billing } = setup();
    billing.getUnservedLines.mockResolvedValue([{ orderLineId: 7, item: 'Lạc rang (đĩa)', qty: 1, status: 'READY' }]);

    await expect(service.hasUnpaidLines(5, tx)).resolves.toBe(true);
  });
});
