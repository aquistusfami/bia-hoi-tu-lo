import { Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { isChargeable, owesCrate } from './cancel-quantities.js';
import { qtyServable } from './line-quantities.js';
import { SessionRepository } from './session.repository.js';

// Việc dở của một phiên cho biên bản bàn giao (BR-F05).
export interface OpenWorkSession {
  id: number;
  status: string;
  tables: string[];
  lines: { orderLineId: number; item: string; qty: number; status: string }[]; // order chờ làm, món sẵn sàng chưa mang ra
  pendingCancelRequests: number; // yêu cầu đổi/hủy chưa xử lý
}

// Service export cho module khác gọi (kiến trúc gói: shift ..> session).
@Injectable()
export class SessionService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionRepository,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.realtime.registerQrVerifier((qrToken) => this.sessions.verifyQrToken(qrToken));
  }

  async getQrTracking(qrToken: string) {
    const session = await this.sessions.findQrTracking(qrToken);
    if (!session) throw new NotFoundException('Mã QR không hợp lệ hoặc phiên đã kết thúc');

    return {
      tables: session.tables.map(({ table }) => ({ code: table.code, area: table.area.name })),
      lines: session.orders.flatMap((order) =>
        order.lines.map((line) => ({
          id: line.id,
          menuItemName: line.saleUnit.menuItem.name,
          saleUnitName: line.saleUnit.name,
          qty: line.status === 'CANCELLED' ? line.qtyOrdered : line.qtyOrdered - line.qtyCancelled,
          status: line.status,
        })),
      ),
    };
  }

  async getForBilling(sessionId: number, tx: DbTx) {
    await this.sessions.findByIdForUpdate(sessionId, tx);
    const snapshot = await this.sessions.findOpenForBilling(sessionId, tx);
    if (!snapshot) throw new NotFoundException('Phiên phục vụ không tồn tại');
    return {
      status: snapshot.status,
      lineVersion: snapshot.lineVersion,
      lines: snapshot.orders.flatMap((order) =>
        order.lines.map((line) => ({
          orderLineId: line.id,
          saleUnitId: line.saleUnitId,
          unitPrice: line.unitPrice,
          qtyServed: line.qtyServed,
          qtyReturned: line.qtyReturned,
          qtyWaived: line.qtyWaived,
          bottlesReturned: line.bottlesReturned,
        })),
      ),
    };
  }

  markPaid(sessionId: number, tx: DbTx): Promise<void> {
    return this.sessions.markPaid(sessionId, tx).then(() => undefined);
  }

  // BR-E01: yêu cầu thanh toán (UC-E01 bước 2). Nơi gọi đã khóa hàng phiên và kiểm trạng thái.
  markAwaitingPayment(sessionId: number, tx: DbTx): Promise<void> {
    return this.sessions.markAwaitingPayment(sessionId, tx).then(() => undefined);
  }

  // UC-E01 bước 3, A1: dòng đã gửi nhưng chưa phục vụ đủ.
  async getUnservedLines(sessionId: number, tx: DbTx) {
    const lines = await this.sessions.findUnservedLines(sessionId, tx);
    return lines.map((l) => ({
      orderLineId: l.id,
      item: `${l.saleUnit.menuItem.name} (${l.saleUnit.name})`,
      qty: l.qtyOrdered - l.qtyCancelled - l.qtyServed,
      status: l.status,
    }));
  }

  // Phiên Đang phục vụ, Chờ thanh toán cho màn hình thu ngân (UC-E01, UC-E02 bước 1).
  async listForCheckout() {
    const rows = await this.sessions.findForCheckout();
    return rows.map((s) => ({
      id: s.id,
      status: s.status,
      lineVersion: s.lineVersion,
      guestCount: s.guestCount,
      openedAt: s.openedAt,
      tables: s.tables.map((t) => t.table.code),
      itemsCheckedBy: s.itemsCheckedBy?.fullName ?? null,
      hasCharge: s.orders.some((o) => o.lines.some((l) => isChargeable(l) || owesCrate(l))),
    }));
  }

  // BR-E02: đã kiểm đồ và chưa có thêm món thì thu ngân lập tạm tính luôn.
  async isItemsChecked(sessionId: number, tx: DbTx): Promise<boolean> {
    return (await this.sessions.findById(sessionId, tx))?.itemsCheckedAt != null;
  }

  countPrebillPrint(sessionId: number, tx: DbTx): Promise<number> {
    return this.sessions.countPrebillPrint(sessionId, tx);
  }

  // BR-F04, BR-F05: phiên chưa đóng trong các khu vực của ca (ai mở cũng tính) và phiên người đó phụ trách ở khu khác,
  // ví dụ khách đã chuyển bàn (BR-D01). Khớp transferAssignedStaff lúc xác nhận (BR-F02).
  async getOpenWorkForStaff(staffId: number, areaIds: number[], tx: DbTx = this.prisma): Promise<OpenWorkSession[]> {
    const sessions = await tx.serviceSession.findMany({
      where: {
        status: { not: 'CLOSED' },
        OR: [{ assignedStaffId: staffId }, { tables: { some: { detachedAt: null, table: { areaId: { in: areaIds } } } } }],
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        status: true,
        tables: { where: { detachedAt: null }, select: { table: { select: { code: true } } } },
        orders: {
          where: { sentAt: { not: null } },
          select: {
            lines: {
              where: { status: { in: ['SENT', 'IN_PROGRESS', 'READY'] } },
              orderBy: { id: 'asc' },
              select: {
                id: true,
                status: true,
                qtyOrdered: true,
                qtyPrepared: true,
                qtyCancelled: true,
                qtyServed: true,
                saleUnit: { select: { name: true, menuItem: { select: { name: true } } } },
                _count: { select: { cancelRequests: { where: { status: { in: ['PENDING', 'AWAITING_APPROVAL'] } } } } },
              },
            },
          },
        },
      },
    });
    return sessions.map((s) => {
      const lines = s.orders.flatMap((o) => o.lines);
      return {
        id: s.id,
        status: s.status,
        tables: s.tables.map((t) => t.table.code),
        // Dòng xong một phần (BR-B08) tách hai: phần còn làm và phần chờ mang ra.
        lines: lines.flatMap((l) => {
          const line = { orderLineId: l.id, item: `${l.saleUnit.menuItem.name} (${l.saleUnit.name})` };
          const ready = qtyServable(l);
          const left = l.qtyOrdered - l.qtyCancelled - l.qtyServed - ready;
          return [
            ...(left > 0 ? [{ ...line, qty: left, status: l.status }] : []),
            ...(ready > 0 ? [{ ...line, qty: ready, status: 'READY' as const }] : []),
          ];
        }),
        pendingCancelRequests: lines.reduce((n, l) => n + l._count.cancelRequests, 0),
      };
    });
  }

  // BR-F02: phiên chưa đóng có bàn (đang gắn) trong các khu vực chuyển phụ trách sang người nhận ca.
  // handedOver: phiên ghi trong biên bản mà người giao vẫn phụ trách, kể cả ở khu khác (BR-D01); phiên đã sang người khác thì giữ nguyên.
  // BR-F03: chỉ đổi người phụ trách, không đổi trạng thái phiên, order hay hóa đơn.
  async transferAssignedStaff(
    areaIds: number[],
    toStaffId: number,
    handedOver: { staffId: number; sessionIds: number[] }[],
    tx: DbTx = this.prisma,
  ): Promise<number> {
    const { count } = await tx.serviceSession.updateMany({
      where: {
        status: { not: 'CLOSED' },
        OR: [
          { tables: { some: { detachedAt: null, table: { areaId: { in: areaIds } } } } },
          ...handedOver.map((h) => ({ assignedStaffId: h.staffId, id: { in: h.sessionIds } })),
        ],
      },
      data: { assignedStaffId: toStaffId },
    });
    return count;
  }
}
