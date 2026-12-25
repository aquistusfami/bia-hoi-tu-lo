import { Injectable } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import type {
  OrderLineStatus,
  Role,
  SessionStatus,
} from '../generated/prisma/client.js';
import type { BillableLine, SaleUnitInfo } from './billing-calculator.js';

// Hợp đồng với module khác (nhom-eh-phan-tich-thiet-ke.md mục 6.2). Payment chỉ phụ thuộc vào các interface này
// qua injection token; PaymentModule nối token với service thật (useExisting).

/** Ảnh chụp phiên để tính tiền (BR-E01, BR-E05). Thứ tự lines = thứ tự gọi món. */
export interface BillingSnapshot {
  status: SessionStatus;
  lineVersion: number;
  lines: BillableLine[];
}

/** Phiên Đang phục vụ hoặc Chờ thanh toán trên màn hình thu ngân (UC-E01 bước 1, UC-E02 bước 1). */
export interface CheckoutSession {
  id: number;
  lineVersion: number;
  status: SessionStatus;
  guestCount: number;
  openedAt: Date;
  tables: string[];
  itemsCheckedBy: string | null; // người kiểm đồ xong (BR-E02); null: chưa kiểm
  hasCharge: boolean; // false: không có món phải trả, đóng phiên được ngay (BR-E16)
}

/** Dòng đã gửi nhưng chưa phục vụ đủ (BR-E01). */
export interface UnservedLine {
  orderLineId: number;
  item: string;
  qty: number;
  status: OrderLineStatus;
}

/** session: SessionService. */
export interface SessionBilling {
  /** Khóa hàng phiên (FOR UPDATE) trong tx, trả trạng thái, lineVersion và dòng món. Phiên không tồn tại: 404. */
  getForBilling(sessionId: number, tx: DbTx): Promise<BillingSnapshot>;
  /** Phiên sang Đã thanh toán, bàn vẫn Có khách (BR-E14). */
  markPaid(sessionId: number, tx: DbTx): Promise<void>;
  /** Phiên sang Chờ thanh toán (BR-E01). */
  markAwaitingPayment(sessionId: number, tx: DbTx): Promise<void>;
  getUnservedLines(sessionId: number, tx: DbTx): Promise<UnservedLine[]>;
  /** Đã kiểm đồ và chưa có thêm món (BR-E02). */
  isItemsChecked(sessionId: number, tx: DbTx): Promise<boolean>;
  /** Tăng số lần in tạm tính, trả số lần tính cả lần này (BR-E05). */
  countPrebillPrint(sessionId: number, tx: DbTx): Promise<number>;
  listForCheckout(): Promise<CheckoutSession[]>;
}
export const SESSION_BILLING = Symbol('SessionBilling');

/** session (TV5): ReturnRequestService. Còn đồ trả chờ quầy bia xác nhận (UC-E01 A5, BR-C08) hoặc chưa kiểm đồ với khách (BR-E02) thì chưa tính tiền. */
export interface PendingReturns {
  hasPending(sessionId: number, tx?: DbTx): Promise<boolean>;
  needsCheck(sessionId: number, tx?: DbTx): Promise<boolean>;
}
export const PENDING_RETURNS = Symbol('PendingReturns');

/** catalog (TV3): CatalogService.getSaleUnits. */
export interface SaleUnitCatalog {
  getSaleUnits(ids: number[]): Promise<SaleUnitInfo[]>;
}
export const SALE_UNIT_CATALOG = Symbol('SaleUnitCatalog');

export interface RealtimeEvent {
  type: string;
  [key: string]: unknown;
}

/** common (TV3): RealtimeGateway.notifyRole – đẩy cảnh báo qua WebSocket. */
export interface RoleNotifier {
  notifyRole(role: Role, event: RealtimeEvent): void;
}
export const ROLE_NOTIFIER = Symbol('RoleNotifier');

/** Đẩy cảnh báo qua WebSocket dùng chung (BR-E09, BR-E11): type thành tên sự kiện, phần còn lại thành data. */
@Injectable()
export class RealtimeRoleNotifier implements RoleNotifier {
  constructor(private readonly gateway: RealtimeGateway) {}

  notifyRole(role: Role, event: RealtimeEvent): void {
    const { type, ...data } = event;
    this.gateway.notifyRole(role, type, data);
  }
}
