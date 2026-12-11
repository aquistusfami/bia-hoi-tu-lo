import type { OrderLineStatus } from '../generated/prisma/client.js';

// Quy tắc số lượng của dòng món (UC-C01). Hàm thuần như BillingCalculator: không đọc CSDL,
// ServeService kiểm ở đây trước khi ghi; CSDL chặn lần cuối bằng order_line_qty_check.

export class LineQuantityError extends Error {}

/** Phần số lượng của OrderLine mà quy tắc cần. */
export interface LineQty {
  status: OrderLineStatus;
  qtyOrdered: number;
  qtyPrepared: number;
  qtyServed: number;
  qtyCancelled: number;
}

/** Giá trị mới cần ghi vào dòng món. */
export interface LineChange {
  qtyServed: number;
  status: OrderLineStatus;
}

/**
 * Số còn phục vụ được (BR-C01 bản chốt #55).
 * Lấy min vì qtyPrepared không giảm khi hủy món đã làm (BR-C04).
 */
export function qtyServable(line: LineQty): number {
  return Math.max(
    0,
    Math.min(line.qtyPrepared, line.qtyOrdered - line.qtyCancelled) -
      line.qtyServed,
  );
}

/**
 * Phục vụ quantity phần của dòng (UC-C01 bước 14).
 * 1 ≤ quantity ≤ qtyServable, sai thì LineQuantityError (A2, BR-C01).
 * Đủ số còn hiệu lực thì Đã phục vụ (BR-C02), chưa đủ giữ trạng thái (A1).
 */
export function applyServe(line: LineQty, quantity: number): LineChange {
  if (!Number.isInteger(quantity) || quantity <= 0)
    throw new LineQuantityError('Số lượng phục vụ phải là số nguyên dương');
  const servable = qtyServable(line);
  if (quantity > servable)
    throw new LineQuantityError(
      `Số lượng phục vụ ${quantity} vượt số còn phục vụ được ${servable}`,
    );
  const qtyServed = line.qtyServed + quantity;
  const effective = line.qtyOrdered - line.qtyCancelled;
  return {
    qtyServed,
    status: qtyServed >= effective ? 'SERVED' : line.status, // BR-C02
  };
}

// ---- Trả đồ chai/lon/két (UC-E01 bước 5–7, BR-C08, BR-E03, BR-E04) ----

/**
 * P07 "chỉ chai/lon nguyên nắp; bia hơi đã rót không trả": tham số chỉ là chữ, không có cờ trên món,
 * nên nhận biết đồ được trả bằng tên đơn vị bán, hoặc đơn vị có số chai (két). Chỉ sửa ở đây
 * (docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 6).
 */
export const RETURNABLE_UNIT_NAMES = ['chai', 'lon'] as const;

/** Phần đơn vị bán cần cho trả đồ. */
export interface ReturnUnit {
  name: string;
  bottlesPerUnit: number | null;
  refundPerBottle: number | null;
}

/** Phần số lượng của OrderLine cần cho trả đồ. */
export interface ReturnLineQty {
  status: OrderLineStatus;
  qtyServed: number;
  qtyReturned: number;
  qtyWaived: number;
  bottlesReturned: number;
}

/** Giá trị mới cần ghi vào dòng món khi quầy bia xác nhận. */
export interface ReturnChange {
  qtyReturned: number;
  bottlesReturned: number;
  status: OrderLineStatus;
}

/** P07: đơn vị bán được trả. */
export function isReturnable(unit: ReturnUnit): boolean {
  const name = unit.name.trim().toLowerCase();
  return (
    (RETURNABLE_UNIT_NAMES as readonly string[]).includes(name) ||
    unit.bottlesPerUnit != null
  );
}

/**
 * Dòng két bán giá riêng trả theo chai, trừ theo giá hoàn mỗi chai (BR-E04).
 * Cùng điều kiện với BillingCalculator (refundPerBottle) để tính tiền khớp.
 */
export function returnsByBottle(unit: ReturnUnit): boolean {
  return unit.refundPerBottle != null && unit.bottlesPerUnit != null;
}

/**
 * Số còn trả được (UC-E01 A3): đơn vị thường `đã phục vụ − đã trả − được miễn`;
 * dòng két theo chai `(đã phục vụ − được miễn) × số chai/két − số chai đã trả`.
 */
export function maxReturn(line: ReturnLineQty, unit: ReturnUnit): number {
  if (!isReturnable(unit)) return 0;
  if (returnsByBottle(unit))
    return Math.max(
      0,
      (line.qtyServed - line.qtyWaived) * (unit.bottlesPerUnit ?? 0) -
        line.bottlesReturned,
    );
  return Math.max(0, line.qtyServed - line.qtyReturned - line.qtyWaived);
}

/**
 * Ghi quantity đồ trả quầy bia đã nhận (bước 7, BR-C08). 0 ≤ quantity ≤ maxReturn, sai thì LineQuantityError.
 * Dòng Đã phục vụ không còn số lượng tính tiền thì sang Đã trả; dòng còn món chưa phục vụ giữ trạng thái.
 */
export function applyReturn(
  line: ReturnLineQty,
  unit: ReturnUnit,
  quantity: number,
): ReturnChange {
  if (!isReturnable(unit))
    throw new LineQuantityError(
      'Món này không nhận trả (chỉ chai/lon nguyên nắp, P07)',
    );
  if (!Number.isInteger(quantity) || quantity < 0)
    throw new LineQuantityError('Số trả phải là số nguyên không âm');
  const max = maxReturn(line, unit);
  if (quantity > max)
    throw new LineQuantityError(
      `Số trả ${quantity} vượt số còn trả được ${max}${returnsByBottle(unit) ? ' chai' : ''}`,
    );
  const byBottle = returnsByBottle(unit);
  const change = {
    qtyReturned: line.qtyReturned + (byBottle ? 0 : quantity),
    bottlesReturned: line.bottlesReturned + (byBottle ? quantity : 0),
  };
  const left = maxReturn({ ...line, ...change }, unit);
  return {
    ...change,
    status:
      quantity > 0 && line.status === 'SERVED' && left === 0
        ? 'RETURNED'
        : line.status,
  };
}
