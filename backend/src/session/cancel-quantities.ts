import type { OrderLineStatus } from '../generated/prisma/client.js';
import { LineQuantityError } from './line-quantities.js';

// Quy tắc số lượng khi hủy món, miễn tiền (UC-C02). Hàm thuần như line-quantities.ts: không đọc CSDL,
// CancelRequestService kiểm ở đây trước khi ghi; CSDL chặn lần cuối bằng order_line_qty_check.
// Tách file riêng để không đụng line-quantities.ts (PR trả chai/lon #91 cũng sửa file đó).

/** Phần số lượng của OrderLine mà quy tắc hủy, miễn tiền cần. */
export interface CancelLineQty {
  status: OrderLineStatus;
  qtyOrdered: number;
  qtyPrepared: number;
  qtyServed: number;
  qtyCancelled: number;
  qtyReturned: number;
  qtyWaived: number;
}

/** Cách chia số khách muốn hủy thành hai yêu cầu (mục 4.2, bước 6–8). */
export interface CancelSplit {
  /** Phần chưa làm: yêu cầu Chờ xác nhận, gửi bếp/quầy (BR-C04 "Đã gửi", "Đang làm"). */
  toStation: number;
  /** Phần đã làm chưa phục vụ: yêu cầu Chờ quản ca duyệt (BR-C04 "Sẵn sàng trở đi", A4). */
  toSupervisor: number;
}

/** Trạng thái dòng được hủy: đã gửi, chưa phục vụ đủ. */
const CANCELLABLE: OrderLineStatus[] = ['SENT', 'IN_PROGRESS', 'READY'];

/** Số còn hiệu lực = đã gọi − đã hủy. */
const effective = (l: Pick<CancelLineQty, 'qtyOrdered' | 'qtyCancelled'>) =>
  l.qtyOrdered - l.qtyCancelled;

/** Phần chưa làm của dòng: còn hiệu lực mà bếp/quầy chưa báo xong. */
export function qtyUnprepared(
  line: Pick<CancelLineQty, 'qtyOrdered' | 'qtyCancelled' | 'qtyPrepared'>,
): number {
  return Math.max(0, effective(line) - line.qtyPrepared);
}

/** Số còn hủy được = còn hiệu lực − đã phục vụ (BR-C01: đã phục vụ + đã hủy ≤ đã gọi). */
export function qtyCancellable(line: CancelLineQty): number {
  if (!CANCELLABLE.includes(line.status)) return 0;
  return Math.max(0, effective(line) - line.qtyServed);
}

/** Số còn miễn tiền được = đã phục vụ − đã trả − đã miễn (BR-E03, BR-C10). */
export function qtyWaivable(
  line: Pick<CancelLineQty, 'qtyServed' | 'qtyReturned' | 'qtyWaived'>,
): number {
  return Math.max(0, line.qtyServed - line.qtyReturned - line.qtyWaived);
}

/** Dòng còn phải xử lý hoặc còn tính tiền: chặn đóng phiên theo luồng thường (BR-E16). */
export function isChargeable(
  line: Pick<CancelLineQty, 'status' | 'qtyServed' | 'qtyReturned' | 'qtyWaived'>,
): boolean {
  return CANCELLABLE.includes(line.status) || (line.status === 'SERVED' && qtyWaivable(line) > 0);
}

/** Két bán giá riêng trả hết chai vẫn còn tiền khi giá két lớn hơn tổng giá hoàn các chai (BR-E04). */
export function owesCrate(
  line: Pick<CancelLineQty, 'qtyServed' | 'qtyWaived'> & {
    unitPrice: number;
    bottlesReturned: number;
    saleUnit: { refundPerBottle: number | null };
  },
): boolean {
  const { refundPerBottle } = line.saleUnit;
  return (
    refundPerBottle != null &&
    (line.qtyServed - line.qtyWaived) * line.unitPrice > line.bottlesReturned * refundPerBottle
  );
}

/**
 * Chia số hủy theo BR-C04 (mục 4.2): phần chưa làm lấy trước và gửi bếp/quầy,
 * phần còn lại (đã làm, chưa phục vụ) chờ quản ca duyệt.
 * 1 ≤ quantity ≤ qtyCancellable, sai thì LineQuantityError. Phần đã phục vụ không hủy được (A4: trả đồ hoặc miễn tiền).
 */
export function splitCancel(
  line: CancelLineQty,
  quantity: number,
): CancelSplit {
  if (!Number.isInteger(quantity) || quantity <= 0)
    throw new LineQuantityError('Số lượng hủy phải là số nguyên dương');
  const max = qtyCancellable(line);
  if (quantity > max)
    throw new LineQuantityError(
      max === 0
        ? 'Dòng món không còn phần hủy được; món đã phục vụ thì trả đồ hoặc miễn tiền'
        : `Số lượng hủy ${quantity} vượt số còn hủy được ${max}`,
    );
  const toStation = Math.min(quantity, qtyUnprepared(line));
  return { toStation, toSupervisor: quantity - toStation };
}

/** Giá trị mới cần ghi vào dòng món sau khi hủy. */
export interface CancelChange {
  qtyCancelled: number;
  status: OrderLineStatus;
}

/**
 * Hủy quantity phần của dòng (BR-C07: chỉ đổi số đã hủy và trạng thái, không xóa dòng).
 * 1 ≤ quantity ≤ qtyCancellable. Trạng thái sau khi hủy (mục 5.2):
 * hủy hết → Đã hủy; đã phục vụ đủ phần còn lại → Đã phục vụ (BR-C02);
 * đã làm đủ phần còn lại → Sẵn sàng; còn lại giữ trạng thái.
 */
export function applyCancel(
  line: CancelLineQty,
  quantity: number,
): CancelChange {
  if (!Number.isInteger(quantity) || quantity <= 0)
    throw new LineQuantityError('Số lượng hủy phải là số nguyên dương');
  const max = qtyCancellable(line);
  if (quantity > max)
    throw new LineQuantityError(
      `Số lượng hủy ${quantity} vượt số còn hủy được ${max}`,
    );
  const qtyCancelled = line.qtyCancelled + quantity;
  const left = line.qtyOrdered - qtyCancelled;
  let status: OrderLineStatus = line.status;
  if (left === 0) status = 'CANCELLED';
  else if (line.qtyServed >= left) status = 'SERVED';
  else if (line.qtyPrepared >= left) status = 'READY';
  return { qtyCancelled, status };
}

/**
 * Bếp/quầy báo dừng được stoppableQty phần (bước 5, A2, A3): 0 ≤ stoppableQty ≤ requested
 * và không vượt phần chưa làm hiện tại (bếp có thể đã làm xong thêm sau khi nhận yêu cầu).
 */
export function checkStoppable(
  line: CancelLineQty,
  requested: number,
  stoppableQty: number,
): void {
  if (!Number.isInteger(stoppableQty) || stoppableQty < 0)
    throw new LineQuantityError('Số dừng được phải là số nguyên ≥ 0');
  const max = Math.min(requested, qtyUnprepared(line));
  if (stoppableQty > max)
    throw new LineQuantityError(
      `Chỉ dừng được tối đa ${max} (phần chưa làm của yêu cầu)`,
    );
}

/** Miễn tiền quantity phần đã phục vụ (A7, A8, BR-C10). 1 ≤ quantity ≤ qtyWaivable. */
export function applyWaive(line: CancelLineQty, quantity: number): number {
  if (!Number.isInteger(quantity) || quantity <= 0)
    throw new LineQuantityError('Số lượng miễn tiền phải là số nguyên dương');
  const max = qtyWaivable(line);
  if (quantity > max)
    throw new LineQuantityError(
      max === 0
        ? 'Dòng món không còn phần đã phục vụ để miễn tiền'
        : `Số lượng miễn tiền ${quantity} vượt số còn miễn được ${max}`,
    );
  return line.qtyWaived + quantity;
}
