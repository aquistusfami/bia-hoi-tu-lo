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
