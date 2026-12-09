import { BillingCalculator, type BilledLine } from './billing-calculator.js';
import {
  aggregateRevenue,
  dayRange,
  localMidnight,
  ReportRangeError,
  revenueCsv,
} from './revenue-report.js';

// UC-H01 A4, BR-H14. Số liệu V1, V2, V3 (docs/dac-ta/nhom-eh.md mục 2.2).

const FOOD = 1;
const BEER = 2;
const calc = new BillingCalculator();
const v1: BilledLine[] = [
  { orderLineId: 1, quantity: 1, amount: 600_000, taxGroupId: FOOD },
  { orderLineId: 2, quantity: 1, amount: 400_000, taxGroupId: BEER },
];
const dec = [
  { taxGroupId: FOOD, rate: 8 },
  { taxGroupId: BEER, rate: 10 },
];
const jan = [
  { taxGroupId: FOOD, rate: 10 },
  { taxGroupId: BEER, rate: 10 },
];

describe('aggregateRevenue', () => {
  // Hóa đơn 1: V1 thanh toán 31/12/2026; hóa đơn 2: V2 thanh toán 01/01/2027 (BR-H02);
  // hóa đơn 3: V3 (giảm 50.000) thanh toán 31/12/2026.
  const report = aggregateRevenue('2026-12-31', '2027-01-01', [
    { invoiceId: 1, taxLines: calc.taxByGroup(v1, 0, dec) },
    { invoiceId: 2, taxLines: calc.taxByGroup(v1, 0, jan) },
    { invoiceId: 3, taxLines: calc.taxByGroup(v1, 50_000, dec) },
  ]);

  it('tách theo nhóm thuế và thuế suất: cùng nhóm đồ ăn nhưng 8% và 10% là hai dòng', () => {
    expect(report.rows).toEqual([
      // V1 + V3: 600.000 + 570.000; thuế 44.444 + 42.222
      { taxGroupId: FOOD, rate: 8, invoiceCount: 2, grossAmount: 1_170_000, taxAmount: 86_666, netAmount: 1_083_334 },
      // V2: 54.545
      { taxGroupId: FOOD, rate: 10, invoiceCount: 1, grossAmount: 600_000, taxAmount: 54_545, netAmount: 545_455 },
      // 400.000 × 2 + 380.000; thuế 36.364 × 2 + 34.545
      { taxGroupId: BEER, rate: 10, invoiceCount: 3, grossAmount: 1_180_000, taxAmount: 107_273, netAmount: 1_072_727 },
    ]);
  });

  it('dòng tổng đếm hóa đơn khác nhau, cộng tiền khớp các dòng; doanh thu chỉ gồm phần phân bổ (sau giảm)', () => {
    expect(report.total).toEqual({
      invoiceCount: 3,
      grossAmount: 2_950_000, // 1.000.000 + 1.000.000 + 950.000
      taxAmount: 248_484,
      netAmount: 2_701_516,
    });
  });

  it('không có hóa đơn: không dòng nào, tổng bằng 0', () => {
    expect(aggregateRevenue('2026-12-01', '2026-12-01', [])).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
      rows: [],
      total: { invoiceCount: 0, grossAmount: 0, netAmount: 0, taxAmount: 0 },
    });
  });
});

describe('dayRange', () => {
  it('tính cả hai đầu: [00:00 ngày đầu, 00:00 ngày sau ngày cuối) theo giờ máy chủ', () => {
    expect(dayRange('2026-12-31', '2027-01-01')).toEqual({
      start: new Date(2026, 11, 31),
      end: new Date(2027, 0, 2),
    });
    expect(localMidnight('2027-01-01').getHours()).toBe(0);
  });

  it.each([
    ['2026-12-31', '2026-12-30'],
    ['2026-13-01', '2026-12-31'],
    ['31/12/2026', '2026-12-31'],
  ])('khoảng ngày không hợp lệ %s → %s', (from, to) => {
    expect(() => dayRange(from, to)).toThrow(ReportRangeError);
  });
});

describe('revenueCsv (A4 bước 3)', () => {
  it('có BOM, tiêu đề tiếng Việt, dòng tổng cộng; ô có dấu phẩy được đặt trong ngoặc kép', () => {
    const r = aggregateRevenue('2026-12-31', '2026-12-31', [
      { invoiceId: 1, taxLines: calc.taxByGroup(v1, 0, dec) },
    ]);
    const csv = revenueCsv(r, (id) => (id === FOOD ? 'Đồ ăn, đồ uống không cồn' : 'Bia, rượu'));
    expect(csv.startsWith('﻿')).toBe(true);
    expect(csv.slice(1).split('\r\n')).toEqual([
      'Nhóm thuế,Thuế suất (%),Số hóa đơn,Thành tiền gồm thuế,Giá chưa thuế,Tiền thuế',
      '"Đồ ăn, đồ uống không cồn",8,1,600000,555556,44444',
      '"Bia, rượu",10,1,400000,363636,36364',
      'Tổng cộng,,1,1000000,919192,80808',
      '',
    ]);
  });
});
