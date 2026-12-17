import type { TaxLine } from './billing-calculator.js';
import { addDays, isIsoDate, type IsoDate } from './tax-schedule.js';

// Doanh thu theo nhóm thuế (UC-H01 A4, BR-H14). Hàm thuần: nhận thuế từng nhóm của từng hóa đơn
// (BillingCalculator.taxByGroup theo issuedAt, BR-H02, BR-H03) rồi cộng theo (nhóm thuế, thuế suất).
// Thuế cộng từ từng hóa đơn đã làm tròn, nên khớp tổng thuế in trên các hóa đơn.

export interface InvoiceTax {
  invoiceId: number;
  taxLines: TaxLine[];
}

export interface RevenueTotals {
  invoiceCount: number; // số hóa đơn
  grossAmount: number; // thành tiền đã gồm thuế (sau giảm giá)
  netAmount: number; // giá chưa thuế
  taxAmount: number; // tiền thuế
}

export interface RevenueRow extends RevenueTotals {
  taxGroupId: number;
  rate: number; // phần trăm
}

export interface RevenueReport {
  from: IsoDate;
  to: IsoDate;
  rows: RevenueRow[];
  total: RevenueTotals;
}

export class ReportRangeError extends Error {}

/** Kiểm khoảng ngày [from, to] (tính cả hai đầu) và trả mốc giờ máy chủ [start, end) để lọc issuedAt. */
export function dayRange(from: IsoDate, to: IsoDate): { start: Date; end: Date } {
  if (!isIsoDate(from) || !isIsoDate(to))
    throw new ReportRangeError('Ngày dạng YYYY-MM-DD');
  if (from > to)
    throw new ReportRangeError('Ngày bắt đầu phải không sau ngày kết thúc');
  return { start: localMidnight(from), end: localMidnight(addDays(to, 1)) };
}

/** 00:00 theo giờ địa phương của máy chủ (BR-G10), cùng quy ước với localDate ở tax-schedule.ts. */
export function localMidnight(day: IsoDate): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function aggregateRevenue(
  from: IsoDate,
  to: IsoDate,
  invoices: InvoiceTax[],
): RevenueReport {
  const rows = new Map<string, RevenueRow & { ids: Set<number> }>();
  for (const inv of invoices) {
    for (const t of inv.taxLines) {
      const key = `${t.taxGroupId}|${t.rate}`;
      const row = rows.get(key) ?? {
        taxGroupId: t.taxGroupId,
        rate: t.rate,
        invoiceCount: 0,
        grossAmount: 0,
        netAmount: 0,
        taxAmount: 0,
        ids: new Set<number>(),
      };
      row.ids.add(inv.invoiceId);
      row.grossAmount += t.taxableAmount;
      row.netAmount += t.netAmount;
      row.taxAmount += t.taxAmount;
      rows.set(key, row);
    }
  }
  const out = [...rows.values()]
    .map(({ ids, ...r }) => ({ ...r, invoiceCount: ids.size }))
    .sort((a, b) => a.taxGroupId - b.taxGroupId || a.rate - b.rate);
  return {
    from,
    to,
    rows: out,
    total: {
      // Dòng tổng đếm số hóa đơn khác nhau (một hóa đơn có thể có nhiều nhóm thuế).
      invoiceCount: new Set(
        invoices.filter((i) => i.taxLines.length).map((i) => i.invoiceId),
      ).size,
      grossAmount: out.reduce((s, r) => s + r.grossAmount, 0),
      netAmount: out.reduce((s, r) => s + r.netAmount, 0),
      taxAmount: out.reduce((s, r) => s + r.taxAmount, 0),
    },
  };
}

/** UC-H01 A4 bước 3: CSV cho kế toán (UTF-8 có BOM để Excel đọc đúng tiếng Việt). */
export function revenueCsv(
  report: RevenueReport,
  groupName: (taxGroupId: number) => string = (id) => `Nhóm ${id}`,
): string {
  const head = [
    'Nhóm thuế',
    'Thuế suất (%)',
    'Số hóa đơn',
    'Thành tiền gồm thuế',
    'Giá chưa thuế',
    'Tiền thuế',
  ];
  const cell = (v: string | number) => {
    // Tên do người dùng nhập phải được đọc như văn bản khi mở bằng bảng tính.
    const s = typeof v === 'string' && /^\s*[=+@-]/.test(v) ? "'" + v : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const line = (r: RevenueTotals, name: string, rate: number | '') =>
    [name, rate, r.invoiceCount, r.grossAmount, r.netAmount, r.taxAmount]
      .map(cell)
      .join(',');
  return (
    '﻿' +
    [
      head.join(','),
      ...report.rows.map((r) => line(r, groupName(r.taxGroupId), r.rate)),
      line(report.total, 'Tổng cộng', ''),
    ].join('\r\n') +
    '\r\n'
  );
}
