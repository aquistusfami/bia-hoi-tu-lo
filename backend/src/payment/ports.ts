import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import type { Role, SessionStatus } from '../generated/prisma/client.js';
import type { BillableLine, SaleUnitInfo } from './billing-calculator.js';

// Hợp đồng với module khác mà main chưa có (nhom-eh-phan-tich-thiet-ke.md mục 6.2, mục 9 điểm 3).
// Payment chỉ phụ thuộc vào các interface này qua injection token; khi TV2/TV3 thêm service thật,
// PaymentModule đổi provider sang useExisting (xem payment.module.ts), không sửa InvoiceService/PaymentService.

/** Ảnh chụp phiên để tính tiền (BR-E01, BR-E05). Thứ tự lines = thứ tự gọi món. */
export interface BillingSnapshot {
  status: SessionStatus;
  lineVersion: number;
  lines: BillableLine[];
}

/** session (TV2): SessionService.getForBilling, markPaid. */
export interface SessionBilling {
  /** Khóa hàng phiên (FOR UPDATE) trong tx, trả trạng thái, lineVersion và dòng món. Phiên không tồn tại: 404. */
  getForBilling(sessionId: number, tx: DbTx): Promise<BillingSnapshot>;
  /** Phiên sang Đã thanh toán, bàn vẫn Có khách (BR-E14). */
  markPaid(sessionId: number, tx: DbTx): Promise<void>;
}
export const SESSION_BILLING = Symbol('SessionBilling');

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

// ---- Bản tạm cho tới khi ghép: app vẫn khởi động, route cần module chưa có trả 503 ----

const notReady = (what: string) =>
  new ServiceUnavailableException(`Chưa ghép ${what}, chờ module tương ứng`);

@Injectable()
export class PendingSessionBilling implements SessionBilling {
  getForBilling(): Promise<BillingSnapshot> {
    throw notReady('SessionService.getForBilling (TV2)');
  }
  markPaid(): Promise<void> {
    throw notReady('SessionService.markPaid (TV2)');
  }
}

@Injectable()
export class PendingSaleUnitCatalog implements SaleUnitCatalog {
  getSaleUnits(): Promise<SaleUnitInfo[]> {
    throw notReady('CatalogService.getSaleUnits (TV3)');
  }
}

/** Đẩy cảnh báo qua WebSocket dùng chung (BR-E09, BR-E11): type thành tên sự kiện, phần còn lại thành data. */
@Injectable()
export class RealtimeRoleNotifier implements RoleNotifier {
  constructor(private readonly gateway: RealtimeGateway) { }

  notifyRole(role: Role, event: RealtimeEvent): void {
    const { type, ...data } = event;
    this.gateway.notifyRole(role, type, data);
  }
}
