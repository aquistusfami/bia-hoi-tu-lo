import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CredentialsService } from '../auth/credentials.service.js';
import { AuditService } from '../audit/audit.service.js';
import { BilledLineGuard } from '../common/billed-line.guard.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { DomainEventBus } from '../common/domain-event.bus.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import type {
  CancelRequestStatus,
  OrderLineStatus,
  PrepStation,
  SessionStatus,
} from '../generated/prisma/client.js';
import {
  applyCancel,
  applyWaive,
  checkStoppable,
  qtyUnprepared,
  splitCancel,
} from './cancel-quantities.js';
import {
  CancelRequestRepository,
  type CancelRequestRow,
} from './cancel-request.repository.js';
import type {
  ApprovalInput,
  CreateCancelInput,
  DecisionInput,
  StationResponseInput,
  WaiveInput,
} from './cancel-request.schemas.js';
import { findLineLockingSession } from './lock-line.js';
import { LineQuantityError } from './line-quantities.js';
import { OrderRepository } from './order.repository.js';
import {
  type LockedLine,
  ServiceLineRepository,
} from './service-line.repository.js';
import { SessionRepository } from './session.repository.js';

// UC-C02 Đổi, hủy món, xử lý sự cố món (docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 4.2, 5.3;
// seq_design_c02.puml, seq_design_c02_approval.puml). Mỗi thao tác một giao dịch: khóa dòng món,
// ghi cancel_request, order_line, line_version, audit_log cùng nhau; realtime chỉ phát sau commit.

/** Yêu cầu hủy hiển thị cho phục vụ, bếp/quầy, quản ca. */
export interface CancelRequestView {
  id: number;
  orderLineId: number;
  sessionId: number;
  tables: string[];
  menuItemName: string;
  saleUnitName: string;
  station: PrepStation;
  quantity: number;
  stoppableQty: number | null;
  /** Phần bếp/quầy chưa làm của dòng: trạm chỉ dừng được tối đa min(quantity, unprepared). */
  unprepared: number;
  reason: string;
  status: CancelRequestStatus;
  requestedBy: { id: number; fullName: string };
  createdAt: Date;
  resolvedAt: Date | null;
}

/** Kết quả miễn tiền (A7, A8). */
export interface WaiveResult {
  lineId: number;
  sessionId: number;
  qtyWaived: number;
  version: number;
}

/** Phiên còn hủy, miễn tiền được: Đang phục vụ, Chờ thanh toán (tiền điều kiện UC-C02). */
const OPEN_SESSION: SessionStatus[] = ['SERVING', 'AWAITING_PAYMENT'];

const conflict = (code: string, message: string) =>
  new ConflictException({ code, message });
const lineChanged = () =>
  conflict('LINE_CHANGED', 'Dòng món vừa thay đổi, tải lại danh sách');
const stateChanged = () =>
  conflict(
    'CANCEL_STATE_CHANGED',
    'Yêu cầu hủy đã được xử lý hoặc đổi trạng thái, tải lại danh sách',
  );

export function cancelRequestView(r: CancelRequestRow): CancelRequestView {
  const line = r.orderLine;
  return {
    id: r.id,
    orderLineId: r.orderLineId,
    sessionId: line.order.sessionId,
    tables: line.order.session.tables.map((t) => t.table.code),
    menuItemName: line.saleUnit.menuItem.name,
    saleUnitName: line.saleUnit.name,
    station: line.saleUnit.menuItem.station,
    quantity: r.quantity,
    stoppableQty: r.stoppableQty,
    unprepared: qtyUnprepared(line),
    reason: r.reason,
    status: r.status,
    requestedBy: r.requestedBy,
    createdAt: r.createdAt,
    resolvedAt: r.resolvedAt,
  };
}

/** Số lượng của dòng món ghi vào nhật ký trước/sau (BR-G05). */
const lineSnapshot = (l: {
  status: OrderLineStatus;
  qtyServed: number;
  qtyCancelled: number;
  qtyWaived: number;
}) => ({
  status: l.status,
  qtyServed: l.qtyServed,
  qtyCancelled: l.qtyCancelled,
  qtyWaived: l.qtyWaived,
});

/** Việc phát sau commit của một thao tác. */
interface AfterCommit {
  views: CancelRequestView[];
  /** Dòng món đổi số lượng: cập nhật trang QR (BR-B12). */
  line?: {
    id: number;
    status: OrderLineStatus;
    qtyServed: number;
    qrToken: string;
  };
}

@Injectable()
export class CancelRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: CancelRequestRepository,
    private readonly lines: ServiceLineRepository,
    private readonly orders: OrderRepository,
    private readonly sessions: SessionRepository,
    private readonly billedLines: BilledLineGuard,
    private readonly credentials: CredentialsService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly events: DomainEventBus,
    private readonly gateway: RealtimeGateway,
    private readonly currentShift: CurrentShift,
  ) {}

  /** GET /sessions/{id}/cancel-requests: yêu cầu của phiên, mới nhất trước. */
  async listBySession(sessionId: number): Promise<CancelRequestView[]> {
    return (await this.requests.findBySession(sessionId)).map(
      cancelRequestView,
    );
  }

  /** GET /stations/{station}/cancel-requests (bước 4): yêu cầu chờ trạm trả lời. Export cho dispatch (mục 3.2). */
  async findPendingForStation(
    user: AuthUser,
    station: PrepStation,
  ): Promise<CancelRequestView[]> {
    assertStationAccess(station, user);
    return (await this.requests.findPendingForStation(station)).map(
      cancelRequestView,
    );
  }

  /**
   * POST /order-lines/{id}/cancel-requests (bước 1–4, A1, A4): chia số hủy theo BR-C04,
   * phần chưa làm → Chờ xác nhận (gửi bếp/quầy), phần đã làm chưa phục vụ → Chờ quản ca duyệt.
   */
  async create(
    user: AuthUser,
    lineId: number,
    input: CreateCancelInput,
    device?: string,
  ): Promise<CancelRequestView[]> {
    const views = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const line = await this.lockOpenLine(lineId, tx);
      if (line.status === 'NOT_SENT')
        throw new BadRequestException({
          code: 'LINE_NOT_SENT',
          message: 'Dòng chưa gửi: sửa hoặc xóa trên order nháp', // A1, BR-B04
        });
      if (line.version !== input.version) throw lineChanged();
      await this.assertNotBilled(line.id, tx); // BR-E08
      if ((await this.requests.countOpenForLine(line.id, tx)) > 0)
        throw conflict(
          'CANCEL_PENDING',
          'Dòng món đang có yêu cầu hủy chưa xử lý xong',
        );

      const split = this.quantity('INVALID_CANCEL_QUANTITY', () =>
        splitCancel(line, input.quantity),
      );
      const now = this.clock.now();
      const parts: [CancelRequestStatus, number][] = [
        ['PENDING', split.toStation],
        ['AWAITING_APPROVAL', split.toSupervisor],
      ];
      const created: CancelRequestView[] = [];
      for (const [status, quantity] of parts) {
        if (quantity === 0) continue;
        const row = await this.requests.create(
          {
            orderLineId: line.id,
            quantity,
            reason: input.reasonText, // BR-C06
            status,
            requestedById: user.id,
            createdAt: now,
          },
          tx,
        );
        await this.audit.record(
          {
            action: 'CANCEL_REQUESTED',
            actorId: user.id,
            device,
            target: `cancel_request:${row.id}`,
            before: lineSnapshot(line),
            after: { orderLineId: line.id, quantity, status },
            reason: input.reasonText,
          },
          tx,
        );
        created.push(cancelRequestView(row));
      }
      return created;
    });

    this.afterCommit({ views }, 'created');
    return views;
  }

  /**
   * POST /cancel-requests/{id}/station-response (bước 5, A2, A3, A5): bếp/quầy báo số dừng được.
   * Phần dừng được hủy ngay. Dừng hết → Chấp nhận; vừa làm xong → Chờ quản ca duyệt;
   * còn lại giữ Chờ xác nhận với stoppableQty đã ghi, chờ khách quyết định (mục 5.3).
   */
  async respondAsStation(
    user: AuthUser,
    id: number,
    input: StationResponseInput,
    device?: string,
  ): Promise<CancelRequestView> {
    const result = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx);
      const found = await this.requests.findById(id, tx);
      if (!found) throw new NotFoundException('Không tìm thấy yêu cầu hủy');
      assertStationAccess(found.orderLine.saleUnit.menuItem.station, user); // BR-G01: đúng trạm của món

      const line = await this.lockOpenLine(found.orderLineId, tx);
      const req = await this.lockRequest(id, tx);
      if (req.status !== 'PENDING' || req.stoppableQty !== null)
        throw stateChanged();

      const stoppable = input.stoppableQty;
      this.quantity('INVALID_STOPPABLE_QTY', () =>
        checkStoppable(line, req.quantity, stoppable),
      );
      const rest = req.quantity - stoppable;
      const status: CancelRequestStatus =
        rest === 0
          ? 'ACCEPTED'
          : input.finished
            ? 'AWAITING_APPROVAL'
            : 'PENDING';
      const now = this.clock.now();

      const changed =
        stoppable > 0
          ? await this.cancelOnLine(line, stoppable, tx)
          : undefined;
      await this.transition(
        id,
        'PENDING',
        {
          status,
          stoppableQty: stoppable,
          confirmedById: user.id,
          ...(status === 'ACCEPTED' ? { resolvedAt: now } : {}),
        },
        tx,
      );
      if (changed)
        await this.audit.record(
          {
            action: 'CANCEL_CONFIRMED', // báo cáo chốt ca đọc mã này (BR-F08)
            actorId: user.id,
            device,
            target: `order_line:${line.id}`,
            before: lineSnapshot(line),
            after: {
              ...lineSnapshot(changed),
              cancelRequestId: id,
              quantity: stoppable,
            },
            reason: req.reason,
          },
          tx,
        );
      if (status === 'AWAITING_APPROVAL')
        await this.audit.record(
          {
            action: 'CANCEL_ESCALATED', // A5: vừa làm xong, chờ quản ca
            actorId: user.id,
            device,
            target: `cancel_request:${id}`,
            after: { quantity: rest, status },
            reason: req.reason,
          },
          tx,
        );

      return {
        views: [cancelRequestView(await this.reload(id, tx))],
        line: changed && { ...changed, qrToken: line.order.session.qrToken },
      };
    });

    this.afterCommit(result, 'resolved');
    return result.views[0];
  }

  /** POST /cancel-requests/{id}/decision (A3.1, A3.2): khách giữ món → Từ chối; vẫn hủy → Chờ quản ca duyệt. */
  async decide(
    user: AuthUser,
    id: number,
    input: DecisionInput,
    device?: string,
  ): Promise<CancelRequestView> {
    const result = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx);
      const found = await this.requests.findById(id, tx);
      if (!found) throw new NotFoundException('Không tìm thấy yêu cầu hủy');
      await this.lockOpenLine(found.orderLineId, tx);
      const req = await this.lockRequest(id, tx);
      // Chờ khách: Chờ xác nhận, bếp/quầy đã ghi số dừng được (mục 5.3).
      if (req.status !== 'PENDING' || req.stoppableQty === null)
        throw stateChanged();

      const rest = req.quantity - req.stoppableQty;
      const status: CancelRequestStatus = input.keep
        ? 'REJECTED'
        : 'AWAITING_APPROVAL';
      await this.transition(
        id,
        'PENDING',
        { status, ...(input.keep ? { resolvedAt: this.clock.now() } : {}) },
        tx,
      );
      await this.audit.record(
        {
          action: input.keep ? 'CANCEL_KEPT' : 'CANCEL_ESCALATED',
          actorId: user.id,
          device,
          target: `cancel_request:${id}`,
          after: { quantity: rest, status },
          reason: req.reason,
        },
        tx,
      );
      return { views: [cancelRequestView(await this.reload(id, tx))] };
    });

    this.afterCommit(result, 'resolved');
    return result.views[0];
  }

  /**
   * POST /cancel-requests/{id}/approval (A3.2, A4, A5 + UC-G04): quản ca duyệt bằng PIN.
   * PIN kiểm trước giao dịch để lần sai vẫn được lưu (mục 3.3). Duyệt: hủy phần còn lại
   * quantity − (stoppableQty ?? 0), không tính tiền; không duyệt: món tiếp tục làm và tính tiền.
   */
  async approve(
    user: AuthUser,
    id: number,
    input: ApprovalInput,
    device?: string,
  ): Promise<CancelRequestView> {
    const found = await this.requests.findById(id);
    if (!found) throw new NotFoundException('Không tìm thấy yêu cầu hủy');
    if (found.status !== 'AWAITING_APPROVAL') throw stateChanged();
    const supervisor = await this.credentials.verifySupervisorPin(
      input.supervisorId,
      input.pin,
      `cancel_request:${id}`,
      device,
    ); // UC-G04, BR-G03: sai PIN 401, bị khóa hoặc chưa nhận ca 403

    const result = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx);
      const line = await this.lockOpenLine(found.orderLineId, tx);
      const req = await this.lockRequest(id, tx);
      if (req.status !== 'AWAITING_APPROVAL') throw stateChanged();
      const now = this.clock.now();
      const rest = req.quantity - (req.stoppableQty ?? 0);

      let changed:
        Awaited<ReturnType<CancelRequestService['cancelOnLine']>> | undefined;
      if (input.approved) {
        await this.assertNotBilled(line.id, tx); // BR-E08
        // BR-C04: dòng chỉ ghi tổng số đã hủy. Hủy phần đã làm trước thì phần chưa làm bị coi là đã làm xong,
        // bếp/quầy không dừng được nữa; nên chờ bếp/quầy trả lời trước.
        if ((await this.requests.countUnansweredForLine(line.id, tx)) > 0)
          throw conflict(
            'STATION_NOT_ANSWERED',
            'Bếp/quầy chưa trả lời phần chưa làm của món này. Chờ trả lời xong rồi duyệt',
          );
        try {
          changed = await this.cancelOnLine(line, rest, tx, true);
        } catch (e) {
          if (e instanceof LineQuantityError)
            throw conflict(
              'CANCEL_QTY_CHANGED',
              `Không còn đủ ${rest} phần để hủy (món đã được phục vụ); dùng miễn tiền`,
            );
          throw e;
        }
      }
      await this.transition(
        id,
        'AWAITING_APPROVAL',
        {
          status: input.approved ? 'APPROVED' : 'DENIED',
          approvedById: supervisor.id,
          resolvedAt: now,
        },
        tx,
      );
      await this.audit.record(
        {
          action: input.approved ? 'CANCEL_APPROVED' : 'CANCEL_DENIED', // BR-F08 đọc CANCEL_APPROVED
          actorId: user.id,
          approverId: supervisor.id, // BR-G04: người duyệt ghi riêng người đề nghị
          device,
          target: `order_line:${line.id}`,
          before: lineSnapshot(line),
          after: {
            ...lineSnapshot(changed ?? line),
            cancelRequestId: id,
            quantity: input.approved ? rest : 0,
          },
          reason: req.reason,
        },
        tx,
      );
      return {
        views: [cancelRequestView(await this.reload(id, tx))],
        line: changed && { ...changed, qrToken: line.order.session.qrToken },
      };
    });

    this.afterCommit(result, 'resolved');
    return result.views[0];
  }

  /**
   * POST /order-lines/{id}/waive (A7, A8, BR-C10): miễn tiền phần đã phục vụ, quản ca duyệt bằng PIN.
   * Chỉ trên phần đã phục vụ chưa trả, chưa miễn (BR-E03). Không tạo yêu cầu hủy.
   */
  async waive(
    user: AuthUser,
    lineId: number,
    input: WaiveInput,
    device?: string,
  ): Promise<WaiveResult> {
    const supervisor = await this.credentials.verifySupervisorPin(
      input.supervisorId,
      input.pin,
      `order_line:${lineId}`,
      device,
    ); // UC-G04

    const { result, qrToken, status, qtyServed } =
      await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx);
        const line = await this.lockOpenLine(lineId, tx);
        if (line.version !== input.version) throw lineChanged();
        await this.assertNotBilled(line.id, tx); // BR-E08
        const qtyWaived = this.quantity('INVALID_WAIVE_QUANTITY', () =>
          applyWaive(line, input.quantity),
        );
        const count = await this.lines.updateCounts(
          line.id,
          line.version,
          { qtyWaived },
          tx,
        );
        if (count === 0) throw lineChanged();
        const sessionId = line.order.sessionId;
        await this.sessions.bumpLineVersion(sessionId, tx); // BR-E05
        await this.audit.record(
          {
            action: 'ITEM_WAIVED', // BR-F08 đọc mã này
            actorId: user.id,
            approverId: supervisor.id, // BR-G04
            device,
            target: `order_line:${line.id}`,
            before: lineSnapshot(line),
            after: {
              ...lineSnapshot({ ...line, qtyWaived }),
              quantity: input.quantity,
            },
            reason: input.reasonText, // BR-C06
          },
          tx,
        );
        return {
          result: {
            lineId: line.id,
            sessionId,
            qtyWaived,
            version: line.version + 1,
          },
          qrToken: line.order.session.qrToken,
          status: line.status,
          qtyServed: line.qtyServed,
        };
      });

    // Sau commit: màn hình phục vụ của phiên tải lại; trang QR không có thông tin cá nhân (BR-B12).
    this.gateway.emitToRoom(
      `session:${result.sessionId}`,
      'line.waived',
      result,
    );
    this.gateway.notifyQr(qrToken, 'line.status_changed', {
      lineId: result.lineId,
      status,
      qtyServed,
    });
    return result;
  }

  /** Khóa dòng món (SELECT … FOR UPDATE của TV3), phiên phải còn phục vụ. */
  private async lockOpenLine(lineId: number, tx: DbTx): Promise<LockedLine> {
    const line = await findLineLockingSession(
      this.orders,
      this.sessions,
      lineId,
      tx,
    );
    if (!line) throw new NotFoundException('Không tìm thấy dòng món');
    if (!OPEN_SESSION.includes(line.order.session.status))
      throw conflict(
        'SESSION_NOT_OPEN',
        'Phiên đã thanh toán hoặc đã đóng, không hủy, miễn tiền được',
      );
    return line;
  }

  private async lockRequest(id: number, tx: DbTx): Promise<CancelRequestRow> {
    const req = await this.requests.findByIdForUpdate(id, tx);
    if (!req) throw new NotFoundException('Không tìm thấy yêu cầu hủy');
    return req;
  }

  private async reload(id: number, tx: DbTx): Promise<CancelRequestRow> {
    return (await this.requests.findById(id, tx))!;
  }

  private async transition(
    id: number,
    from: CancelRequestStatus,
    data: Parameters<CancelRequestRepository['updateIfStatus']>[2],
    tx: DbTx,
  ): Promise<void> {
    if ((await this.requests.updateIfStatus(id, from, data, tx)) === 0)
      throw stateChanged();
  }

  private async assertNotBilled(lineId: number, tx: DbTx): Promise<void> {
    if ((await this.billedLines.lockedLineIds([lineId], tx)).includes(lineId))
      throw conflict(
        'LINE_BILLED',
        'Dòng món thuộc hóa đơn đã thu tiền hoặc đang chờ xác nhận chuyển khoản, không hủy hay miễn tiền được; dùng giảm giá (BR-E13)',
      );
  }

  /** Đổi lỗi số lượng của hàm thuần thành 400 kèm mã. */
  private quantity<T>(code: string, fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof LineQuantityError)
        throw new BadRequestException({ code, message: e.message });
      throw e;
    }
  }

  /**
   * Cộng số đã hủy (BR-C07), đổi trạng thái theo mục 5.2, tăng version dòng và lineVersion của phiên (BR-E05).
   * raw = true: để LineQuantityError đi ra cho nơi gọi tự đổi mã lỗi.
   */
  private async cancelOnLine(
    line: LockedLine,
    quantity: number,
    tx: DbTx,
    raw = false,
  ) {
    const change = raw
      ? applyCancel(line, quantity)
      : this.quantity('INVALID_CANCEL_QUANTITY', () =>
          applyCancel(line, quantity),
        );
    const becameReady = change.status === 'READY' && line.status !== 'READY';
    const count = await this.lines.updateCounts(
      line.id,
      line.version,
      { ...change, ...(becameReady ? { readyAt: this.clock.now() } : {}) },
      tx,
    );
    if (count === 0) throw lineChanged();
    await this.sessions.bumpLineVersion(line.order.sessionId, tx);
    return {
      id: line.id,
      status: change.status,
      qtyServed: line.qtyServed,
      qtyCancelled: change.qtyCancelled,
      qtyWaived: line.qtyWaived,
    };
  }

  /**
   * Realtime sau commit (NFR02). Màn phục vụ của phiên tải lại qua phòng session:{id};
   * bếp/quầy nhận yêu cầu mới và cập nhật danh sách; người gửi yêu cầu nhận kết quả;
   * quản ca nhận yêu cầu chờ duyệt. Sự kiện miền cancel.requested / cancel.resolved (#71) phát cho module khác.
   */
  private afterCommit(result: AfterCommit, kind: 'created' | 'resolved'): void {
    const now = this.clock.now();
    for (const v of result.views) {
      this.gateway.emitToRoom(`session:${v.sessionId}`, 'cancel.updated', v);
      if (kind === 'created' && v.status === 'PENDING') {
        this.gateway.notifyStation(v.station, 'cancel.requested', v);
        this.events.publish('cancel.requested', {
          cancelRequestId: v.id,
          orderLineId: v.orderLineId,
          sessionId: v.sessionId,
          station: v.station,
          quantity: v.quantity,
          reason: v.reason,
          requestedAt: v.createdAt,
        });
      }
      if (kind === 'resolved') {
        this.gateway.notifyStation(v.station, 'cancel.updated', v);
        this.gateway.notifyUser(v.requestedBy.id, 'cancel.resolved', v);
        this.events.publish('cancel.resolved', {
          cancelRequestId: v.id,
          orderLineId: v.orderLineId,
          sessionId: v.sessionId,
          status: v.status,
          stoppableQty: v.stoppableQty,
          resolvedAt: v.resolvedAt ?? now,
        });
      }
      if (v.status === 'AWAITING_APPROVAL')
        this.gateway.notifyRole('QUAN_CA', 'cancel.awaiting_approval', v);
    }
    if (result.line)
      this.gateway.notifyQr(result.line.qrToken, 'line.status_changed', {
        lineId: result.line.id,
        status: result.line.status,
        qtyServed: result.line.qtyServed,
      });
  }
}

/** BR-G01: bếp chỉ trả lời món của bếp, quầy bia món của quầy; quản ca mọi trạm (như DispatchService). */
export function assertStationAccess(
  station: PrepStation,
  user: AuthUser,
): void {
  if (user.role === 'QUAN_CA') return;
  if (station === 'KITCHEN' && user.role === 'BEP') return;
  if (station === 'BAR' && user.role === 'QUAY_BIA') return;
  throw new ForbiddenException(
    'Không đúng trạm chế biến được phân quyền (BR-G01)',
  );
}
