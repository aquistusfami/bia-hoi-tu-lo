import {
  BillingError,
  type BillableLine,
  type BilledLine,
} from './billing-calculator.js';

// Dòng hóa đơn ↔ dòng món (BR-E07, BR-B01). Hàm thuần như BillingCalculator: không đọc CSDL.
// Hóa đơn chỉ lưu phần số lượng (invoice_line.quantity); thành tiền tính lại từ ảnh chụp phiên
// (/amountDue không lưu, docs/05 mục 2).

export interface InvoiceLineQty {
  orderLineId: number;
  quantity: number;
}

/**
 * Thành tiền của phần số lượng q thuộc một dòng món. Cả dòng thì lấy đúng thành tiền đã tính
 * (dòng két đã trừ chai trả, BR-E04); một phần thì q × đơn giá chốt (BR-E03), không vượt thành tiền cả dòng.
 */
export function portion(
  full: BilledLine,
  unitPrice: number,
  q: number,
): BilledLine {
  if (q >= full.quantity) return full;
  return { ...full, quantity: q, amount: Math.min(full.amount, q * unitPrice) };
}

/** Tổng số lượng đã thuộc các hóa đơn cho từng dòng món. */
export function coverage(
  invoices: { lines: InvoiceLineQty[] }[],
): Map<number, number> {
  const covered = new Map<number, number>();
  for (const inv of invoices)
    for (const l of inv.lines)
      covered.set(l.orderLineId, (covered.get(l.orderLineId) ?? 0) + l.quantity);
  return covered;
}

/**
 * Các dòng (phần số lượng) có thành tiền > 0 chưa thuộc hóa đơn nào trong covered (UC-E02 bước 2, BR-B01).
 * Giữ thứ tự gọi món để phân bổ giảm giá đúng BR-H05.
 */
export function uncoveredLines(
  billed: BilledLine[],
  lines: BillableLine[],
  covered: Map<number, number>,
): BilledLine[] {
  const price = new Map(lines.map((l) => [l.orderLineId, l.unitPrice]));
  const out: BilledLine[] = [];
  for (const b of billed) {
    if (b.quantity <= 0 || b.amount <= 0) continue;
    const c = covered.get(b.orderLineId) ?? 0;
    const q = b.quantity - c;
    if (q <= 0) continue;
    out.push(c === 0 ? b : portion(b, price.get(b.orderLineId)!, q));
  }
  return out;
}

/** BilledLine của một hóa đơn từ dòng hóa đơn và các dòng món đã tính của phiên, theo thứ tự gọi món. */
export function billedForInvoice(
  invoiceLines: InvoiceLineQty[],
  billed: BilledLine[],
  lines: BillableLine[],
): BilledLine[] {
  const qty = new Map(invoiceLines.map((l) => [l.orderLineId, l.quantity]));
  const price = new Map(lines.map((l) => [l.orderLineId, l.unitPrice]));
  const known = new Set(billed.map((b) => b.orderLineId));
  for (const id of qty.keys())
    if (!known.has(id))
      throw new BillingError(`Dòng món ${id} của hóa đơn không còn trong phiên`);
  return billed
    .filter((b) => qty.has(b.orderLineId))
    .map((b) => portion(b, price.get(b.orderLineId)!, qty.get(b.orderLineId)!));
}

/**
 * Mã hóa đơn, cũng là nội dung chuyển khoản (BR-E11): "HD" + mã phiên + "N" + số thứ tự hóa đơn trong phiên,
 * ví dụ HD125N1. Chữ "N" ngăn cách nên không trùng giữa các phiên; chỉ chữ và số để ngân hàng không cắt ký tự.
 */
export function invoiceCode(sessionId: number, seq: number): string {
  return `HD${sessionId}N${seq}`;
}
