import { BillingError, type BillableLine, type BilledLine } from './billing-calculator.js';
import {
  billedForInvoice,
  byAmountSplit,
  coverage,
  equalSplit,
  invoiceCode,
  nextInvoiceSeq,
  portion,
  SplitError,
  splitByItem,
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
    expect(c.get(2)?.quantity).toBe(12);
  });

  it('BR-E04, BR-E07: két đã tách rồi khách mới trả chai: tiền trừ chai tính đúng một lần', () => {
    // Tách 1 + 1 lúc chưa trả chai: 300.000 mỗi hóa đơn. Trả 5 chai thì cả dòng còn 530.000.
    const second = { lines: [{ orderLineId: 3, quantity: 1, amount: 300_000 }] };
    const first = uncoveredLines([all[2]], lines, coverage([second]));
    expect(first).toEqual([billed(3, 1, 230_000)]);
    // Lập lại hóa đơn thứ hai theo hóa đơn đầu: vẫn 300.000, tổng đúng 530.000.
    expect(uncoveredLines([all[2]], lines, coverage([{ lines: first }]))).toEqual([billed(3, 1, 300_000)]);
    expect(billedForInvoice(first, all, lines)).toEqual(first);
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

describe('splitByItem (UC-E03 theo món, BR-E07)', () => {
  // dòng 3 là két có trả 5 chai (V5): không chia lẻ được
  const kegLines = [src(1, 300_000), src(2, 20_000), { ...src(3, 300_000), bottlesReturned: 5 }];
  const amounts = (parts: BilledLine[][]) => parts.map((p) => p.reduce((s, l) => s + l.amount, 0));
  const codeOf = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(SplitError);
      return (e as SplitError).code;
    }
    throw new Error('không ném lỗi');
  };

  it('gán một phần số lượng; phần chưa gán vào hóa đơn đầu; tổng bằng phần tách', () => {
    const parts = splitByItem(all, kegLines, [[], [{ orderLineId: 2, quantity: 5 }], [{ orderLineId: 1, quantity: 1 }]]);
    expect(parts).toEqual([
      [billed(1, 1, 300_000), billed(2, 15, 300_000), billed(3, 2, 530_000)],
      [billed(2, 5, 100_000)],
      [billed(1, 1, 300_000)],
    ]);
    expect(amounts(parts).reduce((a, b) => a + b)).toBe(1_530_000);
  });

  it('dòng két có trả chai: cả dòng vào một hóa đơn được, chia lẻ thì 400', () => {
    expect(amounts(splitByItem(all, kegLines, [[], [{ orderLineId: 3, quantity: 2 }]]))).toEqual([1_000_000, 530_000]);
    expect(codeOf(() => splitByItem(all, kegLines, [[], [{ orderLineId: 3, quantity: 1 }]]))).toBe('LINE_NOT_DIVISIBLE');
  });

  it('gán vượt số lượng, dòng không thuộc phần tách, gán trùng: 400', () => {
    expect(codeOf(() => splitByItem(all, kegLines, [[{ orderLineId: 2, quantity: 15 }], [{ orderLineId: 2, quantity: 6 }]]))).toBe('INVALID_SPLIT_QUANTITY');
    expect(codeOf(() => splitByItem(all, kegLines, [[], [{ orderLineId: 9, quantity: 1 }]]))).toBe('LINE_NOT_SPLITTABLE');
    expect(codeOf(() => splitByItem(all, kegLines, [[], [{ orderLineId: 2, quantity: 1 }, { orderLineId: 2, quantity: 1 }]]))).toBe('INVALID_SPLIT_QUANTITY');
    expect(codeOf(() => splitByItem(all, kegLines, [[], [{ orderLineId: 2, quantity: 1.5 }]]))).toBe('INVALID_SPLIT_QUANTITY');
  });

  it('dưới 2 hóa đơn, hoặc có hóa đơn không có món: 400', () => {
    expect(codeOf(() => splitByItem(all, kegLines, [[]]))).toBe('SPLIT_TOO_FEW');
    expect(codeOf(() => splitByItem(all, kegLines, [[], []]))).toBe('EMPTY_SPLIT_PART');
    const everything = all.map((b) => ({ orderLineId: b.orderLineId, quantity: b.quantity }));
    expect(codeOf(() => splitByItem(all, kegLines, [[], everything]))).toBe('EMPTY_SPLIT_PART'); // hóa đơn đầu rỗng
  });
});

describe('equalSplit / byAmountSplit (UC-E03 A1, A2, BR-E07)', () => {
  const codeOf1 = (fn: () => unknown) => {
    try {
      fn();
    } catch (e) {
      expect(e).toBeInstanceOf(SplitError);
      return (e as SplitError).code;
    }
    throw new Error('không ném lỗi');
  };

  it('chia đều làm tròn xuống 1.000đ, phần dư vào hóa đơn đầu, tổng bằng số phải trả', () => {
    expect(equalSplit(1_000_000, 3)).toEqual([334_000, 333_000, 333_000]);
    expect(equalSplit(1_000_000, 3).reduce((a, b) => a + b)).toBe(1_000_000);
    expect(equalSplit(100_500, 2)).toEqual([50_500, 50_000]);
    expect(codeOf1(() => equalSplit(1_000_000, 1))).toBe('SPLIT_TOO_FEW');
    expect(codeOf1(() => equalSplit(1_500, 2))).toBe('INVALID_SPLIT_AMOUNT'); // mỗi hóa đơn 0đ
  });

  it('theo số tiền: hóa đơn cuối nhận phần còn lại; tổng sai hoặc có hóa đơn ≤ 0 thì 400', () => {
    expect(byAmountSplit(1_000_000, [300_000, 200_000])).toEqual([300_000, 200_000, 500_000]);
    expect(codeOf1(() => byAmountSplit(1_000_000, []))).toBe('INVALID_SPLIT_AMOUNT');
    expect(codeOf1(() => byAmountSplit(1_000_000, [1_000_000]))).toBe('INVALID_SPLIT_AMOUNT');
    expect(codeOf1(() => byAmountSplit(1_000_000, [600_000, 600_000]))).toBe('INVALID_SPLIT_AMOUNT');
    expect(codeOf1(() => byAmountSplit(1_000_000, [0]))).toBe('INVALID_SPLIT_AMOUNT');
    expect(codeOf1(() => byAmountSplit(1_000_000, [-1_000]))).toBe('INVALID_SPLIT_AMOUNT');
    expect(codeOf1(() => byAmountSplit(1_000_000, [100_000.5]))).toBe('INVALID_SPLIT_AMOUNT');
  });
});

describe('nextInvoiceSeq', () => {
  it('lớn hơn mọi số đang có, kể cả khi hóa đơn giữa đã bị xóa do gộp lại', () => {
    expect(nextInvoiceSeq([])).toBe(1);
    expect(nextInvoiceSeq([{ code: invoiceCode(5, 1) }, { code: invoiceCode(5, 3) }])).toBe(4);
  });
});
