import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { DomainEventBus, type DomainEventMap } from '../common/domain-event.bus.js';
import { ParamService } from '../common/param.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import type { PrepStation } from '../generated/prisma/client.js';
import { OrderLineService, type StationLineAction, undoableQty } from '../session/order-line.service.js';
import { PrepTicketRepository } from './prep-ticket.repository.js';

const LATE_SCAN_MS = 60_000;

interface LateWaitParam {
  minutes: number;
}

// UC-B02 ★ & UC-B03: điều phối phiếu bếp/quầy, chế biến FIFO, cảnh báo chậm P06 và báo hết món.
@Injectable()
export class DispatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DispatchService.name);
  private readonly unsubscribers: (() => void)[] = [];
  private readonly alertedOverdueIds = new Set<number>();
  private readonly dispatchingOrderIds = new Set<number>();
  private reconciling = false;
  private overdueTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: PrepTicketRepository,
    private readonly orderLines: OrderLineService,
    private readonly catalog: CatalogService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly params: ParamService,
    private readonly events: DomainEventBus,
    private readonly realtime: RealtimeGateway,
    private readonly currentShift: CurrentShift,
  ) {}

  onModuleInit(): void {
    this.unsubscribers.push(
      this.events.on('order.sent', (evt) => this.onOrderSent(evt)),
      this.events.on('session.table_changed', (evt) => this.onTableChanged(evt)),
    );
    void this.reconcilePendingTickets().catch((err: unknown) => {
      this.logger.error('Lỗi đối soát phiếu bếp/quầy khi khởi động', err instanceof Error ? err.stack : String(err));
    });
    this.overdueTimer = setInterval(() => {
      void this.reconcilePendingTickets().catch((err: unknown) => {
        this.logger.error('Lỗi đối soát phiếu bếp/quầy định kỳ', err instanceof Error ? err.stack : String(err));
      });
      void this.scanOverdueLines().catch((err: unknown) => {
        this.logger.error('Lỗi quét món quá thời gian P06', err instanceof Error ? err.stack : String(err));
      });
    }, LATE_SCAN_MS);
    this.overdueTimer.unref();
  }

  onModuleDestroy(): void {
    for (const off of this.unsubscribers) off();
    this.unsubscribers.length = 0;
    if (this.overdueTimer) {
      clearInterval(this.overdueTimer);
      this.overdueTimer = null;
    }
  }

  // BR-B05, NFR01: nhận sự kiện OrderSent sau commit, tự tách phiếu theo trạm bếp/quầy và đẩy WebSocket.
  async onOrderSent(evt: DomainEventMap['order.sent']): Promise<void> {
    const lines = await this.orderLines.findByIds(evt.lineIds);
    await this.dispatchOrderLines(evt.orderId, evt.sessionId, evt.sentAt, lines);
  }

  // BR-B05, BR-B06: đối soát các dòng món đã gửi nhưng chưa gắn phiếu (sau crash/lỗi sự kiện), giữ nguyên sentAt gốc.
  async reconcilePendingTickets(): Promise<number> {
    if (this.reconciling) return 0;
    this.reconciling = true;
    try {
      const lines = await this.orderLines.findSubmittedLinesMissingPrepTicket();
      if (lines.length === 0) return 0;

      const byOrder = new Map<number, typeof lines>();
      for (const line of lines) {
        const list = byOrder.get(line.orderId) ?? [];
        list.push(line);
        byOrder.set(line.orderId, list);
      }

      let recoveredTickets = 0;
      for (const [orderId, orderLines] of byOrder) {
        const first = orderLines[0];
        const sentAt = first.order.sentAt ?? first.createdAt;
        try {
          recoveredTickets += await this.dispatchOrderLines(orderId, first.order.sessionId, sentAt, orderLines);
        } catch (err) {
          this.logger.error(
            `Lỗi đối soát phiếu cho order #${orderId}`,
            err instanceof Error ? err.stack : String(err),
          );
        }
      }
      return recoveredTickets;
    } finally {
      this.reconciling = false;
    }
  }

  private async dispatchOrderLines(
    orderId: number,
    sessionId: number,
    sentAt: Date,
    lines: Awaited<ReturnType<OrderLineService['findByIds']>>,
  ): Promise<number> {
    const pendingLines = lines.filter((l) => l.prepTicketId == null);
    if (pendingLines.length === 0 || this.dispatchingOrderIds.has(orderId)) return 0;

    // Tránh race trong cùng tiến trình giữa sự kiện order.sent và vòng quét đối soát.
    this.dispatchingOrderIds.add(orderId);
    try {
      const byStation = new Map<PrepStation, typeof pendingLines>();
      for (const line of pendingLines) {
        const station = line.saleUnit.menuItem.station;
        const list = byStation.get(station) ?? [];
        list.push(line);
        byStation.set(station, list);
      }

      const dispatchedTickets = await this.prisma.$transaction(async (tx) => {
        const out: { station: PrepStation; ticketId: number; lines: typeof pendingLines }[] = [];
        for (const [station, stationLines] of byStation) {
          const ticket = await this.tickets.upsertTicket(orderId, station, sentAt, tx);
          const attached = await this.orderLines.attachPrepTicket(
            stationLines.map((l) => l.id),
            ticket.id,
            tx,
          );
          if ((attached?.count ?? 0) > 0) {
            out.push({ station, ticketId: ticket.id, lines: stationLines });
          }
        }
        return out;
      });

      for (const item of dispatchedTickets) {
        const first = item.lines[0];
        this.realtime.notifyStation(item.station, 'order.sent', {
          ticketId: item.ticketId,
          orderId,
          sessionId,
          station: item.station,
          sentAt: sentAt.toISOString(),
          sentByName: first.order.sentBy?.fullName ?? null,
          tableCodes: first.order.session.tables.map((t) => t.table.code),
          lines: item.lines.map((l) => ({
            id: l.id,
            menuItemName: l.saleUnit.menuItem.name,
            saleUnitName: l.saleUnit.name,
            qtyOrdered: l.qtyOrdered,
            note: l.note,
            status: l.status,
          })),
        });
      }
      return dispatchedTickets.length;
    } finally {
      this.dispatchingOrderIds.delete(orderId);
    }
  }

  // BR-D02, UC-B02 A4: chuyển bàn không tạo lại order, chỉ báo cập nhật vị trí bàn cho bếp/quầy.
  onTableChanged(evt: DomainEventMap['session.table_changed']): void {
    const payload = {
      sessionId: evt.sessionId,
      toTableCodes: evt.toTableCodes,
      mergedSessionId: evt.mergedSessionId,
      changedAt: evt.changedAt.toISOString(),
    };
    this.realtime.notifyStation('KITCHEN', 'ticket.table_changed', payload);
    this.realtime.notifyStation('BAR', 'ticket.table_changed', payload);
    this.realtime.notifyAllStaff('session.table_changed', payload); // thông báo món xong của phục vụ đổi bàn ngay (BR-B09)
  }

  // UC-B02 bước 1–2: danh sách dòng món đang chờ/đang làm theo thứ tự FIFO (BR-B08).
  async getStationTickets(station: PrepStation, user: AuthUser) {
    this.assertStationAccess(station, user);

    const lateMinutes = await this.getLateThresholdMinutes();
    const nowMs = this.clock.now().getTime();
    const lines = await this.orderLines.findByStation(station, ['SENT', 'IN_PROGRESS']);

    return lines.map((l) => {
      const sentAt = l.order.sentAt ?? l.createdAt;
      const waitingMinutes = Math.max(0, Math.floor((nowMs - sentAt.getTime()) / 60_000));
      const ticket = l.order.prepTickets.find((t) => t.station === station);
      const effectiveQty = l.qtyOrdered - l.qtyCancelled;
      return {
        lineId: l.id,
        orderId: l.orderId,
        sessionId: l.order.sessionId,
        ticketId: l.prepTicketId ?? ticket?.id ?? null,
        printCount: ticket?.printCount ?? 0,
        station,
        tableCodes: l.order.session.tables.map((t) => t.table.code),
        menuItemId: l.saleUnit.menuItem.id,
        menuItemName: l.saleUnit.menuItem.name,
        saleUnitName: l.saleUnit.name,
        qtyOrdered: l.qtyOrdered,
        qtyCancelled: l.qtyCancelled,
        qtyPrepared: l.qtyPrepared,
        effectiveQty,
        remainingToPrepare: Math.max(0, effectiveQty - l.qtyPrepared),
        note: l.note,
        status: l.status,
        sentAt,
        sentByName: l.order.sentBy?.fullName ?? null,
        waitingMinutes,
        isLate: waitingMinutes >= lateMinutes,
      };
    });
  }

  async getStationReadyLines(station: PrepStation, user: AuthUser) {
    this.assertStationAccess(station, user);
    const lines = await this.orderLines.findStationReadyLines(station);
    return lines.map((line) => ({
      lineId: line.id,
      tableCodes: line.order.session.tables.map((t) => t.table.code),
      menuItemName: line.saleUnit.menuItem.name,
      saleUnitName: line.saleUnit.name,
      note: line.note,
      undoableQty: undoableQty(line),
      qtyPrepared: line.qtyPrepared,
      readyAt: line.readyAt,
    }));
  }

  // UC-B02 bước 3–7, A1, A3, A7: cập nhật trạng thái món và thông báo sau khi lưu.
  async updateLineStatus(lineId: number, action: StationLineAction, qty: number | undefined, user: AuthUser, device?: string, seenPrepared?: number) {
    const [existing] = await this.orderLines.findByIds([lineId]);
    if (!existing) throw new NotFoundException('Dòng món không tồn tại');

    const station = existing.saleUnit.menuItem.station;
    this.assertStationAccess(station, user);
    const apply = async (tx?: DbTx) => {
      await this.currentShift.require(user.id, tx);
      const line = await this.orderLines.applyStationStatus(lineId, action, qty, tx, seenPrepared);
      if ('before' in line) {
        // BR-G05: số lượng trước khi sửa lấy từ dòng đã khóa.
        await this.audit.record({
          action: 'READY_UNDONE',
          reason: 'Báo xong nhầm',
          actorId: user.id,
          device,
          target: `order_line:${lineId}`,
          before: line.before,
          after: {
            status: line.status,
            qtyPrepared: line.qtyPrepared,
            quantity: line.before.qtyPrepared - line.qtyPrepared,
          },
        }, tx);
      }
      return line;
    };
    const updated = action === 'UNDO_READY' ? await this.prisma.$transaction(apply) : await apply();
    const areaIds = [...new Set(updated.order.session.tables.map((t) => t.table.areaId))];
    const tableCodes = updated.order.session.tables.map((t) => t.table.code);

    const statusPayload = {
      lineId: updated.id,
      orderId: updated.orderId,
      sessionId: updated.order.sessionId,
      station,
      menuItemName: updated.saleUnit.menuItem.name,
      saleUnitName: updated.saleUnit.name,
      tableCodes,
      status: updated.status,
      qtyPrepared: updated.qtyPrepared,
      qtyOrdered: updated.qtyOrdered,
      qtyCancelled: updated.qtyCancelled,
      readyAt: updated.readyAt?.toISOString() ?? null,
    };

    this.realtime.notifyStation(station, 'line.status_changed', statusPayload);
    // BR-B12: cập nhật trang QR theo dõi tại bàn (chỉ thông tin món và trạng thái, không có PII).
    this.realtime.notifyQr(updated.order.session.qrToken, 'line.status_changed', {
      lineId: updated.id,
      menuItemName: updated.saleUnit.menuItem.name,
      saleUnitName: updated.saleUnit.name,
      status: updated.status,
      qtyPrepared: updated.qtyPrepared,
      qtyOrdered: updated.qtyOrdered,
      qtyCancelled: updated.qtyCancelled,
    });

    if (action === 'READY' || action === 'UNDO_READY') {
      // BR-B09, NV12: thông báo tới nhân viên phục vụ phụ trách phiên và khu vực của bàn.
      const waiterRooms = [
        `user:${updated.order.session.assignedStaffId}`,
        ...areaIds.map((a) => `area:${a}`),
        `session:${updated.order.sessionId}`, // ai đang mở chi tiết bàn này, kể cả quản ca không nhận khu vực
      ];
      if (action === 'READY') this.realtime.emitToRooms(waiterRooms, 'line.ready', statusPayload);
      // Màn chi tiết bàn của người ngoài khu chỉ nghe phòng phiên; số còn lấy được để phục vụ khỏi bỏ sót phần đã xong.
      else this.realtime.emitToRooms([...waiterRooms, `session:${updated.order.sessionId}`], 'line.ready_undone', { ...statusPayload, qtyLeft: undoableQty(updated) });
    }

    return statusPayload;
  }

  // UC-B01 A8 / BR-B06: in lại phiếu bếp/quầy chỉ tăng printCount, không tạo Order mới.
  async reprintTicket(orderId: number, station: PrepStation, user: AuthUser) {
    this.assertStationAccess(station, user);
    await this.currentShift.require(user.id); // BR-F01

    const ticket = await this.tickets.findByOrderAndStation(orderId, station);
    if (!ticket) throw new NotFoundException('Không tìm thấy phiếu bếp/quầy của order này');

    const bumped = await this.tickets.incrementPrintCount(ticket.id);
    return {
      id: ticket.id,
      orderId: ticket.orderId,
      station: ticket.station,
      printCount: bumped.printCount,
      reprint: true,
      sentAt: ticket.order.sentAt,
      sentByName: ticket.order.sentBy?.fullName ?? null,
      tableCodes: ticket.order.session.tables.map((t) => t.table.code),
      lines: ticket.lines.map((l) => ({
        id: l.id,
        menuItemName: l.saleUnit.menuItem.name,
        qtyOrdered: l.qtyOrdered,
        note: l.note,
      })),
    };
  }

  // UC-B03 (NV22, NV06): báo hết món / có lại món; liệt kê các dòng Đã gửi chưa làm bị ảnh hưởng (BR-B10).
  async setMenuAvailability(menuItemId: number, soldOut: boolean, user: AuthUser, device?: string) {
    const existing = await this.catalog.findMenuItem(menuItemId);
    if (!existing) throw new NotFoundException('Món không tồn tại');

    this.assertStationAccess(existing.station, user);

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx);
      const item = await this.catalog.setAvailability(menuItemId, soldOut, tx);
      await this.audit.record(
        {
          action: 'MENU_AVAILABILITY_CHANGED',
          actorId: user.id,
          device,
          target: `menu_item:${menuItemId}`,
          before: { soldOut: existing.soldOut },
          after: { soldOut: item.soldOut },
        },
        tx,
      );
      return item;
    });

    const now = this.clock.now();
    // BR-B03: cập nhật thực đơn tức thời tới toàn bộ thiết bị phục vụ.
    this.realtime.notifyAllStaff('menu.availability_changed', {
      menuItemId: updated.id,
      name: updated.name,
      station: updated.station,
      soldOut: updated.soldOut,
    });
    this.events.publish('menu.availability_changed', {
      menuItemId: updated.id,
      station: updated.station,
      soldOut: updated.soldOut,
      changedAt: now,
    });

    if (!soldOut) {
      return { item: updated, affectedLines: [] };
    }

    // BR-B10: liệt kê dòng Đã gửi (chưa bắt đầu làm) bị ảnh hưởng để báo phục vụ xử lý theo NV06 / UC-C02.
    const rawAffected = await this.orderLines.findSentNotStartedByMenuItem(menuItemId);
    const affectedLines = rawAffected.map((l) => ({
      lineId: l.id,
      orderId: l.orderId,
      sessionId: l.order.sessionId,
      assignedStaffId: l.order.session.assignedStaffId,
      areaIds: [...new Set(l.order.session.tables.map((t) => t.table.areaId))],
      tableCodes: l.order.session.tables.map((t) => t.table.code),
      qtyEffective: l.qtyOrdered - l.qtyCancelled,
      saleUnitName: l.saleUnit.name,
    }));

    for (const line of affectedLines) {
      const rooms = [`user:${line.assignedStaffId}`, ...line.areaIds.map((a) => `area:${a}`)];
      this.realtime.emitToRooms(rooms, 'menu.sold_out_impacted', {
        menuItemId: updated.id,
        menuItemName: updated.name,
        ...line,
      });
    }

    return { item: updated, affectedLines };
  }

  // UC-B02 A2 / BR-B09, P06: quét các dòng món chờ quá P06 phút để báo chậm cho Quản ca.
  async scanOverdueLines(): Promise<number> {
    const overdue = await this.getOverdueLines();

    const activeIds = new Set(overdue.map((l) => l.lineId));
    for (const id of this.alertedOverdueIds) {
      if (!activeIds.has(id)) this.alertedOverdueIds.delete(id);
    }

    let alertedCount = 0;
    for (const l of overdue) {
      if (this.alertedOverdueIds.has(l.lineId)) continue;
      this.alertedOverdueIds.add(l.lineId);
      alertedCount += 1;
      this.realtime.notifyRole('QUAN_CA', 'dispatch.overdue', l);
    }
    return alertedCount;
  }

  // BR-B09: các dòng món đang chờ quá P06; quản ca đăng nhập sau lúc báo vẫn xem được.
  async getOverdueLines() {
    const thresholdMinutes = await this.getLateThresholdMinutes();
    const now = this.clock.now();
    const overdue = await this.orderLines.findOverdueLines(new Date(now.getTime() - thresholdMinutes * 60_000));
    return overdue.map((l) => ({
      lineId: l.id,
      orderId: l.orderId,
      sessionId: l.order.sessionId,
      station: l.saleUnit.menuItem.station,
      menuItemName: l.saleUnit.menuItem.name,
      tableCodes: l.order.session.tables.map((t) => t.table.code),
      waitingMinutes: Math.floor((now.getTime() - (l.order.sentAt ?? l.createdAt).getTime()) / 60_000),
      thresholdMinutes,
    }));
  }

  private assertStationAccess(station: PrepStation, user: AuthUser): void {
    if (user.role === 'QUAN_CA') return;
    if (station === 'KITCHEN' && user.role === 'BEP') return;
    if (station === 'BAR' && user.role === 'QUAY_BIA') return;
    throw new ForbiddenException('Không đúng trạm chế biến được phân quyền (BR-G01)');
  }

  private async getLateThresholdMinutes(): Promise<number> {
    try {
      const p06 = await this.params.get<LateWaitParam>('P06');
      return typeof p06?.minutes === 'number' && p06.minutes > 0 ? p06.minutes : 15;
    } catch {
      return 15;
    }
  }
}
