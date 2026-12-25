import {
  BillingError,
  type BillableLine,
  type BilledLine,
} from './billing-calculator.js';

// Dòng hóa đơn ↔ dòng món (BR-E07, BR-B01). Hàm thuần như BillingCalculator: không đọc CSDL.
// Hóa đơn chứa cả dòng món thì thành tiền tính lại từ ảnh chụp phiên (/amountDue không lưu, docs/05 mục 2);
// chứa một phần dòng thì dùng thành tiền ghi lúc lập (invoice_line.amount), để tổng các hóa đơn tách luôn bằng
// thành tiền cả dòng khi két có trả chai (BR-E04, BR-E07). Riêng hóa đơn Đã thanh toán: thành tiền, nhóm thuế, tên dòng được chốt
// lúc sang Đã thanh toán (BR-E15, BR-G09, #120), đọc lại bằng frozenBilled.

export interface InvoiceLineQty {
  orderLineId: number;
  quantity: number;
  amount?: number | null; // ghi lúc lập hóa đơn, chốt khi Đã thanh toán; null: hóa đơn lập trước khi ghi cột này
  taxGroupId?: number | null;
  name?: string | null;
}

/**
 * BR-E15, BR-G09: dòng đã chốt của hóa đơn Đã thanh toán; null nếu chưa chốt đủ (hóa đơn chưa trả xong,
 * hoặc trả trước khi có cột chốt) để tính lại từ danh mục như cũ.
 */
export function frozenBilled(invoiceLines: InvoiceLineQty[]): BilledLine[] | null {
  if (!invoiceLines.length || invoiceLines.some((l) => l.amount == null || l.taxGroupId == null)) return null;
  return invoiceLines.map((l) => ({
    orderLineId: l.orderLineId,
    quantity: l.quantity,
    amount: l.amount!,
    taxGroupId: l.taxGroupId!,
  }));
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

/** Phần của một dòng món đã thuộc các hóa đơn. */
export interface Covered {
  quantity: number;
  amount: number; // tổng thành tiền đã ghi
  unpriced: number; // số lượng chưa ghi thành tiền, tính theo đơn giá
}

/** Tổng số lượng và thành tiền đã thuộc các hóa đơn cho từng dòng món. */
export function coverage(
  invoices: { lines: InvoiceLineQty[] }[],
): Map<number, Covered> {
  const covered = new Map<number, Covered>();
  for (const inv of invoices)
    for (const l of inv.lines) {
      const c = covered.get(l.orderLineId) ?? { quantity: 0, amount: 0, unpriced: 0 };
      covered.set(l.orderLineId, {
        quantity: c.quantity + l.quantity,
        amount: c.amount + (l.amount ?? 0),
        unpriced: c.unpriced + (l.amount == null ? l.quantity : 0),
      });
    }
  return covered;
}

/**
 * Các dòng (phần số lượng) có thành tiền > 0 chưa thuộc hóa đơn nào trong covered (UC-E02 bước 2, BR-B01).
 * Phần còn lại nhận thành tiền cả dòng trừ phần đã ghi ở hóa đơn khác, nên tiền trừ chai trả tính đúng một lần
 * (BR-E04, BR-E07). Giữ thứ tự gọi món để phân bổ giảm giá đúng BR-H05.
 */
export function uncoveredLines(
  billed: BilledLine[],
  lines: BillableLine[],
  covered: Map<number, Covered>,
): BilledLine[] {
  const price = new Map(lines.map((l) => [l.orderLineId, l.unitPrice]));
  const out: BilledLine[] = [];
  for (const b of billed) {
    if (b.quantity <= 0 || b.amount <= 0) continue;
    const c = covered.get(b.orderLineId);
    if (!c) {
      out.push(b);
      continue;
    }
    const quantity = b.quantity - c.quantity;
    const amount = b.amount - c.amount - c.unpriced * price.get(b.orderLineId)!;
    if (quantity > 0 && amount > 0) out.push({ ...b, quantity, amount });
  }
  return out;
}

/** BilledLine của một hóa đơn từ dòng hóa đơn và các dòng món đã tính của phiên, theo thứ tự gọi món. */
export function billedForInvoice(
  invoiceLines: InvoiceLineQty[],
  billed: BilledLine[],
  lines: BillableLine[],
): BilledLine[] {
  const own = new Map(invoiceLines.map((l) => [l.orderLineId, l]));
  const price = new Map(lines.map((l) => [l.orderLineId, l.unitPrice]));
  const known = new Set(billed.map((b) => b.orderLineId));
  for (const id of own.keys())
    if (!known.has(id))
      throw new BillingError(`Dòng món ${id} của hóa đơn không còn trong phiên`);
  return billed
    .filter((b) => own.has(b.orderLineId))
    .map((b) => {
      const { quantity, amount } = own.get(b.orderLineId)!;
      return quantity < b.quantity && amount != null
        ? { ...b, quantity, amount }
        : portion(b, price.get(b.orderLineId)!, quantity);
    });
}

/**
 * Mã hóa đơn, cũng là nội dung chuyển khoản (BR-E11): "HD" + mã phiên + "N" + số thứ tự hóa đơn trong phiên,
 * ví dụ HD125N1. Chữ "N" ngăn cách nên không trùng giữa các phiên; chỉ chữ và số để ngân hàng không cắt ký tự.
 */
export function invoiceCode(sessionId: number, seq: number): string {
  return `HD${sessionId}N${seq}`;
}

/** Số thứ tự cho hóa đơn mới của phiên: lớn hơn mọi số đang có (hóa đơn tách bị gộp thì bị xóa nên số có thể không liền). */
export function nextInvoiceSeq(invoices: { code: string }[]): number {
  let max = 0;
  for (const i of invoices) {
    const m = /N(\d+)$/.exec(i.code);
    max = Math.max(max, m ? Number(m[1]) : 0);
  }
  return Math.max(max, invoices.length) + 1;
}

/** Lỗi dữ liệu tách hóa đơn do thu ngân nhập (400 kèm mã). */
export class SplitError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * UC-E03 A1: chia đều tổng số phải trả thành `parts` hóa đơn (BR-E07). Mỗi hóa đơn làm tròn XUỐNG 1.000đ,
 * phần dư dồn vào hóa đơn đầu; tổng luôn bằng total.
 */
export function equalSplit(total: number, parts: number): number[] {
  if (!Number.isInteger(parts) || parts < 2)
    throw new SplitError('SPLIT_TOO_FEW', 'Chia thành ít nhất 2 hóa đơn');
  if (!Number.isInteger(total) || total <= 0)
    throw new BillingError('Không có tiền để chia (BR-E07)');
  const each = Math.floor(total / parts / 1000) * 1000;
  if (each <= 0)
    throw new SplitError(
      'INVALID_SPLIT_AMOUNT',
      `Chia ${total}đ cho ${parts} hóa đơn thì mỗi hóa đơn dưới 1.000đ; giảm số hóa đơn`,
    );
  const out = Array.from({ length: parts }, () => each);
  out[0] += total - each * parts;
  return out;
}

/**
 * UC-E03 A2: số tiền thu ngân nhập cho n−1 hóa đơn, hóa đơn cuối nhận phần còn lại (BR-E07).
 * Tổng đã nhập phải nhỏ hơn tổng tiền để phần còn lại > 0.
 */
export function byAmountSplit(total: number, amounts: number[]): number[] {
  if (!amounts.length)
    throw new SplitError('INVALID_SPLIT_AMOUNT', 'Nhập số tiền của ít nhất một hóa đơn');
  if (amounts.length + 1 > 20)
    throw new SplitError('SPLIT_TOO_FEW', 'Tách thành ít nhất 2 hóa đơn và nhiều nhất 20 hóa đơn');
  if (amounts.some((a) => !Number.isInteger(a) || a <= 0))
    throw new SplitError('INVALID_SPLIT_AMOUNT', 'Mỗi hóa đơn phải có số tiền là số nguyên lớn hơn 0');
  const sum = amounts.reduce((s, a) => s + a, 0);
  if (sum >= total)
    throw new SplitError(
      'INVALID_SPLIT_AMOUNT',
      `Các hóa đơn đã nhập ${sum}đ, phải nhỏ hơn tổng ${total}đ để hóa đơn cuối còn phần còn lại`,
    );
  return [...amounts, total - sum];
}

/**
 * UC-E03 tách theo món (BR-E07, BR-H06). pool: phần tách được (dòng của hóa đơn Mở chưa có giao dịch và dòng mới
 * chưa thuộc hóa đơn nào), thứ tự gọi món. parts[k]: số lượng thu ngân gán cho hóa đơn thứ k (k ≥ 1 có thể rỗng).
 * Phần chưa gán vào hóa đơn đầu (bước 4). Trả dòng của từng hóa đơn; tổng thành tiền bằng tổng của pool.
 */
export function splitByItem(
  pool: BilledLine[],
  lines: BillableLine[],
  parts: InvoiceLineQty[][],
): BilledLine[][] {
  if (parts.length < 2)
    throw new SplitError('SPLIT_TOO_FEW', 'Tách thành ít nhất 2 hóa đơn');
  const src = new Map(lines.map((l) => [l.orderLineId, l]));
  const byLine = new Map(pool.map((b) => [b.orderLineId, b]));
  const assigned = parts.map(() => new Map<number, number>());
  const total = new Map<number, number>();

  parts.forEach((part, k) => {
    for (const { orderLineId, quantity } of part) {
      if (quantity === 0) continue;
      const b = byLine.get(orderLineId);
      if (!b)
        throw new SplitError('LINE_NOT_SPLITTABLE', `Dòng món ${orderLineId} không thuộc phần còn tách được`);
      if (!Number.isInteger(quantity) || quantity < 0)
        throw new SplitError('INVALID_SPLIT_QUANTITY', 'Số lượng gán là số nguyên không âm');
      if (assigned[k].has(orderLineId))
        throw new SplitError('INVALID_SPLIT_QUANTITY', `Dòng món ${orderLineId} gán hai lần vào cùng một hóa đơn`);
      // Dòng két có trả lẻ theo chai: thành tiền không chia theo đơn vị được, giữ cả dòng trong một hóa đơn (bước 3).
      if (src.get(orderLineId)!.bottlesReturned > 0 && quantity !== b.quantity)
        throw new SplitError('LINE_NOT_DIVISIBLE', `Dòng món ${orderLineId} (két có trả chai) phải để nguyên cả dòng trong một hóa đơn`);
      assigned[k].set(orderLineId, quantity);
      total.set(orderLineId, (total.get(orderLineId) ?? 0) + quantity);
    }
  });

  // Bước 4: mỗi đơn vị thuộc đúng một hóa đơn; phần chưa gán vào hóa đơn đầu.
  for (const b of pool) {
    const t = total.get(b.orderLineId) ?? 0;
    if (t > b.quantity)
      throw new SplitError('INVALID_SPLIT_QUANTITY', `Dòng món ${b.orderLineId}: gán ${t}, chỉ có ${b.quantity}`);
    if (t < b.quantity)
      assigned[0].set(b.orderLineId, (assigned[0].get(b.orderLineId) ?? 0) + b.quantity - t);
  }

  const out = assigned.map((qty) =>
    pool
      .filter((b) => qty.has(b.orderLineId))
      .map((b) => portion(b, src.get(b.orderLineId)!.unitPrice, qty.get(b.orderLineId)!)),
  );
  out.forEach((ls, k) => {
    if (!ls.some((l) => l.amount > 0))
      throw new SplitError('EMPTY_SPLIT_PART', `Hóa đơn tách thứ ${k + 1} chưa có món`);
  });
  const sum = (ls: BilledLine[]) => ls.reduce((s, l) => s + l.amount, 0);
  // BR-E07: tổng các hóa đơn bằng số phải trả của phần đã tách.
  if (out.reduce((s, ls) => s + sum(ls), 0) !== sum(pool))
    throw new BillingError('Tổng các hóa đơn tách khác tổng phần tách (BR-E07)');
  return out;
}
