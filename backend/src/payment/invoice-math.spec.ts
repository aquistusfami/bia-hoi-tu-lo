import { BillingError, type BillableLine, type BilledLine } from './billing-calculator.js';
import {
  billedForInvoice,
  coverage,
  invoiceCode,
  portion,
  uncoveredLines,
} from './invoice-math.js';

// Dòng hóa đơn ↔ dòng món (UC-E02 bước 2, BR-B01, BR-E03, BR-E04).

const src = (orderLineId: number, unitPrice: number): BillableLine => ({
  orderLineId,
  saleUnitId: 1,
  unitPrice,
  qtyServed: 0,
  qtyReturned: 0,
  qtyWaived: 0,
  bottlesReturned: 0,
});
const billed = (orderLineId: number, quantity: number, amount: number): BilledLine => ({
  orderLineId,
  quantity,
  amount,
  taxGroupId: 1,
});

const lines = [src(1, 300_000), src(2, 20_000), src(3, 300_000)];
// dòng 3: két 2 × 300.000 trả 5 chai × 14.000 (V5) → 530.000
const all = [billed(1, 2, 600_000), billed(2, 20, 400_000), billed(3, 2, 530_000)];

describe('portion', () => {
  it('cả dòng giữ nguyên thành tiền đã tính (két đã trừ chai trả, BR-E04)', () => {
    expect(portion(all[2], 300_000, 2)).toBe(all[2]);
  });
  it('một phần = số lượng × đơn giá chốt (BR-E03), không vượt thành tiền cả dòng', () => {
    expect(portion(all[1], 20_000, 5)).toEqual(billed(2, 5, 100_000));
    expect(portion(all[2], 300_000, 1)).toEqual(billed(3, 1, 300_000));
  });
});

describe('uncoveredLines (BR-B01)', () => {
  it('chưa có hóa đơn: mọi dòng có thành tiền > 0, giữ thứ tự gọi món', () => {
    const withZero = [...all, billed(4, 0, 0)];
    expect(uncoveredLines(withZero, [...lines, src(4, 1_000)], new Map())).toEqual(all);
  });

  it('bỏ phần số lượng đã thuộc hóa đơn khác; phần còn lại tính theo đơn giá', () => {
    const covered = coverage([
      { lines: [{ orderLineId: 1, quantity: 2 }, { orderLineId: 2, quantity: 15 }] },
    ]);
    expect(uncoveredLines(all, lines, covered)).toEqual([
      billed(2, 5, 100_000),
      all[2],
    ]);
  });

  it('coverage cộng dồn qua nhiều hóa đơn', () => {
    const c = coverage([
      { lines: [{ orderLineId: 2, quantity: 5 }] },
      { lines: [{ orderLineId: 2, quantity: 7 }] },
    ]);
    expect(c.get(2)).toBe(12);
  });
});

describe('billedForInvoice', () => {
  it('dòng của hóa đơn theo thứ tự gọi món, không theo thứ tự dòng hóa đơn', () => {
    expect(
      billedForInvoice(
        [{ orderLineId: 3, quantity: 2 }, { orderLineId: 1, quantity: 2 }],
        all,
        lines,
      ),
    ).toEqual([all[0], all[2]]);
  });

  it('dòng hóa đơn trỏ tới dòng món không còn trong phiên thì báo lỗi', () => {
    expect(() =>
      billedForInvoice([{ orderLineId: 99, quantity: 1 }], all, lines),
    ).toThrow(BillingError);
  });
});

describe('invoiceCode (BR-E11)', () => {
  it('chỉ chữ và số, không trùng giữa các phiên', () => {
    expect(invoiceCode(125, 1)).toBe('HD125N1');
    expect(invoiceCode(1, 21)).not.toBe(invoiceCode(12, 1));
    expect(invoiceCode(1, 21)).toMatch(/^[A-Z0-9]+$/);
  });
});
