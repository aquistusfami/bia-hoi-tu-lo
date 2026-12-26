import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { CancelRequestStatus, PrepStation } from '../generated/prisma/client.js';

// Các sự kiện miền nội bộ đi một chiều qua bus sau khi giao dịch CSDL commit (docs/uml/kien-truc-goi.puml).
export interface DomainEventMap {
  // UC-B01 / BR-B05: session phát sau commit để dispatch lập phiếu bếp/quầy và đẩy WebSocket.
  'order.sent': {
    orderId: number;
    sessionId: number;
    tableIds: number[];
    areaIds: number[];
    lineIds: number[];
    sentAt: Date;
    sentById: number;
  };
  // UC-D01 / BR-D02: chuyển bàn, dispatch cập nhật tên bàn trên phiếu bếp/quầy.
  'session.table_changed': {
    sessionId: number;
    fromTableIds: number[];
    toTableIds: number[];
    toTableCodes: string[]; // mọi bàn của phiên sau khi đổi, không chỉ bàn vừa thêm
    mergedSessionId?: number; // UC-D03: phiên bị gộp, món của nó nay thuộc sessionId
    changedAt: Date;
  };
  // UC-C02 / BR-C04: session phát yêu cầu hủy tới bếp/quầy qua dispatch.
  'cancel.requested': {
    cancelRequestId: number;
    orderLineId: number;
    sessionId: number;
    station: PrepStation;
    quantity: number;
    reason: string;
    requestedAt: Date;
  };
  // UC-C02: kết quả xác nhận/duyệt yêu cầu hủy.
  'cancel.resolved': {
    cancelRequestId: number;
    orderLineId: number;
    sessionId: number;
    status: CancelRequestStatus;
    stoppableQty: number | null;
    resolvedAt: Date;
  };
  // UC-B03 / BR-B03, BR-B10: thay đổi trạng thái còn/hết món.
  'menu.availability_changed': {
    menuItemId: number;
    station: PrepStation;
    soldOut: boolean;
    changedAt: Date;
  };
}

export type DomainEventName = keyof DomainEventMap;
export type DomainEventHandler<K extends DomainEventName> = (payload: DomainEventMap[K]) => void | Promise<void>;

// Bus sự kiện dùng chung trong modular monolith: tách phụ thuộc giữa session và dispatch.
@Injectable()
export class DomainEventBus implements OnModuleDestroy {
  private readonly logger = new Logger(DomainEventBus.name);
  private readonly listeners = new Map<DomainEventName, Set<DomainEventHandler<never>>>();

  on<K extends DomainEventName>(event: K, handler: DomainEventHandler<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    const stored = handler as DomainEventHandler<never>;
    set.add(stored);
    return () => {
      set.delete(stored);
      if (set.size === 0) this.listeners.delete(event);
    };
  }

  publish<K extends DomainEventName>(event: K, payload: DomainEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;

    // Handler có thể đăng ký hoặc hủy đăng ký trong lúc phát sự kiện.
    const listeners = [...set];
    for (const fn of listeners) {
      try {
        const result = (fn as DomainEventHandler<K>)(payload);
        if (result && typeof (result as Promise<void>).then === 'function') {
          void (result as Promise<void>).catch((err: unknown) => {
            this.logger.error(`Lỗi xử lý sự kiện ${event}`, err instanceof Error ? err.stack : String(err));
          });
        }
      } catch (err) {
        this.logger.error(`Lỗi đồng bộ xử lý sự kiện ${event}`, err instanceof Error ? err.stack : String(err));
      }
    }
  }

  onModuleDestroy(): void {
    this.listeners.clear();
  }
}
