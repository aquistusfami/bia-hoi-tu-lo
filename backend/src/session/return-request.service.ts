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
import {
  type DbTx,
  isUniqueViolation,
  PrismaService,
} from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import type { SessionStatus } from '../generated/prisma/client.js';
import { isChargeable, owesCrate } from './cancel-quantities.js';
import {
  applyReturn,
  LineQuantityError,
  maxReturn,
  returnsByBottle,
} from './line-quantities.js';
import { findLineLockingSession } from './lock-line.js';
import { OrderRepository } from './order.repository.js';
import type {
  ConfirmReturnInput,
  ItemsCheckedInput,
  ReturnRequestInput,
} from './return-request.schemas.js';
import { ReturnRequestRepository } from './return-request.repository.js';
import { SessionRepository } from './session.repository.js';

/** Dòng kiểm đồ (UC-E01 bước 4): mọi món đã phục vụ còn tính tiền; mỗi lượt gọi một dòng, đồ được trả kèm yêu cầu đang chờ. */
export interface ReturnableLineView {
  lineId: number;
  sentAt: Date | null; // giờ gửi của lượt gọi, in trên phiếu kiểm đồ
  menuItemName: string;
  saleUnitName: string;
  returnable: boolean; // P07: nhập được số trả
  byBottle: boolean; // dòng két: nhập số chai (BR-E04)
  bottlesPerUnit: number | null;
  qtyServed: number;
  qtyWaived: number;
  qtyReturned: number;
  bottlesReturned: number;
  maxReturn: number; // trừ cả số đang chờ quầy xác nhận
  version: number;
  lineVersion: number; // của phiên, gửi lại khi xác nhận đã kiểm đồ (BR-E02)
  pending: {
    id: number;
    quantity: number;
    requestedBy: string;
    createdAt: Date;
  } | null;
}

/** Yêu cầu chờ trên màn quầy bia. */
export interface PendingReturnView {
  id: number;
  sessionId: number;
  tables: string[];
  lineId: number;
  menuItemName: string;
  saleUnitName: string;
  byBottle: boolean;
  quantity: number;
  requestedBy: string;
  createdAt: Date;
}

/** Phiên còn ghi đồ trả được: Đang phục vụ, Chờ thanh toán (UC-E01 tiền điều kiện). */
const OPEN_SESSION: SessionStatus[] = ['SERVING', 'AWAITING_PAYMENT'];

/** BR-G05: lý do ghi vào nhật ký. Trả đồ chỉ có một lý do theo BR-C08 (P07). */
const RETURN_REASON = 'Khách trả đồ chưa mở, chưa bóc (BR-C08, P07)';
const WITHDRAW_REASON = 'Khách giữ lại đồ, rút yêu cầu trả (UC-E01 A5)';

const conflict = (code: string, message: string) =>
  new ConflictException({ code, message });
const badRequest = (code: string, message: string) =>
  new BadRequestException({ code, message });

type LockedLine = NonNullable<
  Awaited<ReturnType<OrderRepository['findLineWithOrderForUpdate']>>
>;

const unitOf = (line: LockedLine) => line.saleUnit;
const lineName = (line: {
  saleUnit: { name: string; menuItem: { name: string } };
}) => `${line.saleUnit.menuItem.name} (${line.saleUnit.name})`;
const qtySnapshot = (l: {
  qtyServed: number;
  qtyReturned: number;
  qtyWaived: number;
  bottlesReturned: number;
  status: string;
}) => ({
  qtyServed: l.qtyServed,
  qtyReturned: l.qtyReturned,
  qtyWaived: l.qtyWaived,
  bottlesReturned: l.bottlesReturned,
  status: l.status,
});

// UC-E01 bước 4–7 (nhập đồ trả, quầy bia xác nhận): docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 6.
// Một giao dịch mỗi thao tác; sự kiện realtime chỉ phát sau commit (cùng mẫu ServeService).
@Injectable()
export class ReturnRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly returns: ReturnRequestRepository,
    private readonly orders: OrderRepository,
    private readonly sessions: SessionRepository,
    private readonly audit: AuditService,
    private readonly gateway: RealtimeGateway,
    private readonly currentShift: CurrentShift,
    private readonly clock: ClockService,
    private readonly billedLines: BilledLineGuard,
    private readonly credentials: CredentialsService,
  ) {}

  /** GET /sessions/{id}/returnable-lines (bước 4): món đọc cho khách xác nhận (BR-E02). Không còn dòng nào: A2. */
  async listReturnable(sessionId: number, tx?: DbTx): Promise<ReturnableLineView[]> {
    const session = await this.sessions.findById(sessionId, tx);
    if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
    const served = await this.returns.findServedLines(sessionId, tx);
    // BR-E15: dòng đã thuộc hóa đơn đã thu tiền thì không trả được nữa, không hiện để chọn.
    const billed = new Set(
      await this.billedLines.lockedLineIds(
        served.map((l) => l.id),
        tx,
      ),
    );
    return served
      // Dòng vừa miễn hết mà còn yêu cầu trả thì vẫn hiện để rút được.
      .filter(
        (l) => l.returnRequests.length > 0 || (!billed.has(l.id) && (isChargeable(l) || owesCrate(l))),
      )
      .map((l) => {
        const pending = l.returnRequests[0] ?? null;
        const { returnable } = l.saleUnit;
        return {
          lineId: l.id,
          sentAt: l.order.sentAt,
          menuItemName: l.saleUnit.menuItem.name,
          saleUnitName: l.saleUnit.name,
          returnable,
          byBottle: returnsByBottle(l.saleUnit),
          bottlesPerUnit: l.saleUnit.bottlesPerUnit,
          qtyServed: l.qtyServed,
          qtyWaived: l.qtyWaived,
          qtyReturned: l.qtyReturned,
          bottlesReturned: l.bottlesReturned,
          maxReturn: returnable
            ? Math.max(
                0,
                maxReturn(l, l.saleUnit) - (pending?.quantity ?? 0),
              )
            : 0,
          version: l.version,
          lineVersion: session.lineVersion,
          pending: pending && {
            id: pending.id,
            quantity: pending.quantity,
            requestedBy: pending.requestedBy.fullName,
            createdAt: pending.createdAt,
          },
        };
      });
  }

  /** Cho payment (BR-E02): còn món phải trả mà chưa kiểm đồ với khách thì chưa lập tạm tính, hóa đơn. */
  async needsCheck(sessionId: number, tx?: DbTx): Promise<boolean> {
    const session = await this.sessions.findById(sessionId, tx);
    if (session?.itemsCheckedAt) return false;
    return (await this.listReturnable(sessionId, tx)).length > 0;
  }

  /** Cho payment (UC-E01 A5): còn yêu cầu chờ quầy bia thì chưa lập tạm tính. */
  async hasPending(sessionId: number, tx?: DbTx): Promise<boolean> {
    return (await this.returns.countPendingForSession(sessionId, tx)) > 0;
  }

  /** GET /return-requests/pending: màn quầy bia. */
  async listPending(): Promise<PendingReturnView[]> {
    const rows = await this.returns.findPending();
    return rows.map((r) => ({
      id: r.id,
      sessionId: r.orderLine.order.sessionId,
      tables: r.orderLine.order.session.tables.map((t) => t.table.code),
      lineId: r.orderLine.id,
      menuItemName: r.orderLine.saleUnit.menuItem.name,
      saleUnitName: r.orderLine.saleUnit.name,
      byBottle: returnsByBottle(r.orderLine.saleUnit),
      quantity: r.quantity,
      requestedBy: r.requestedBy.fullName,
      createdAt: r.createdAt,
    }));
  }

  /** POST /sessions/{id}/return-requests (bước 5–6, A3): ghi số trả, gửi quầy bia. Chưa đổi số tính tiền. */
  async request(
    user: AuthUser,
    sessionId: number,
    input: ReturnRequestInput,
    device?: string,
  ) {
    const created = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const out: { id: number; lineId: number; quantity: number }[] = [];
      // Khóa theo id tăng dần để hai yêu cầu cùng phiên không khóa chéo.
      for (const item of [...input.lines].sort(
        (a, b) => a.orderLineId - b.orderLineId,
      )) {
        const line = await this.lockLine(item.orderLineId, tx);
        if (line.order.sessionId !== sessionId)
          throw badRequest(
            'LINE_NOT_IN_SESSION',
            `Dòng món ${item.orderLineId} không thuộc phiên ${sessionId}`,
          );
        this.assertOpen(line);
        if (line.version !== item.version)
          throw conflict(
            'LINE_CHANGED',
            'Dòng món vừa thay đổi, tải lại danh sách',
          );
        if (!unitOf(line).returnable)
          throw badRequest(
            'RETURN_NOT_ALLOWED',
            `${lineName(line)} không nhận trả (chỉ chai/lon nguyên nắp, hàng đóng gói chưa bóc, P07)`,
          );
        await this.assertNotBilled(line, tx); // BR-E15
        if (await this.returns.findPendingForLine(line.id, tx))
          throw conflict(
            'RETURN_PENDING',
            `${lineName(line)} đang có yêu cầu trả chờ quầy bia xác nhận`,
          );
        const max = maxReturn(line, unitOf(line));
        if (item.quantity > max)
          throw badRequest(
            'INVALID_RETURN_QUANTITY',
            `${lineName(line)}: số trả ${item.quantity} vượt số còn trả được ${max}${returnsByBottle(unitOf(line)) ? ' chai' : ''}`,
          ); // A3

        let row;
        try {
          row = await this.returns.create(
            {
              orderLineId: line.id,
              quantity: item.quantity,
              requestedById: user.id,
            },
            tx,
          );
        } catch (e) {
          if (isUniqueViolation(e))
            throw conflict(
              'RETURN_PENDING',
              `${lineName(line)} đang có yêu cầu trả chờ quầy bia xác nhận`,
            );
          throw e;
        }
        await this.audit.record(
          {
            action: 'RETURN_REQUESTED',
            actorId: user.id,
            device,
            target: `order_line:${line.id}`,
            before: qtySnapshot(line),
            after: {
              returnRequestId: row.id,
              quantity: item.quantity,
              byBottle: returnsByBottle(unitOf(line)),
            },
            reason: RETURN_REASON,
          },
          tx,
        ); // BR-G05
        out.push({ id: row.id, lineId: line.id, quantity: item.quantity });
      }
      return out;
    });

    // Sau commit: báo quầy bia (bước 6) và các máy đang mở phiên.
    const payload = { sessionId, requests: created };
    this.gateway.notifyStation('BAR', 'return.requested', payload);
    this.gateway.emitToRoom(`session:${sessionId}`, 'return.changed', payload);
    return created;
  }

  /** POST /sessions/{id}/items-checked: kiểm đồ xong, báo thu ngân lập tạm tính (BR-E02). */
  async markChecked(
    user: AuthUser,
    sessionId: number,
    input?: ItemsCheckedInput,
    device?: string,
  ) {
    // Thu ngân không tự xác nhận món của khách: kiểm hộ thì quản ca duyệt bằng PIN (UC-G04).
    // PIN kiểm trước giao dịch để lần sai vẫn được lưu (BR-G03).
    let approverId: number | undefined;
    if (user.role === 'THU_NGAN') {
      if (!input?.supervisorId || !input.pin)
        throw new ForbiddenException({
          code: 'SUPERVISOR_REQUIRED',
          message:
            'Phục vụ kiểm đồ với khách; thu ngân kiểm hộ thì cần quản ca duyệt',
        });
      approverId = (
        await this.credentials.verifySupervisorPin(
          input.supervisorId,
          input.pin,
          `session:${sessionId}`,
          device,
        )
      ).id;
    }
    const checkedAt = this.clock.now(); // BR-G10
    await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const session = await this.sessions.findByIdForUpdate(sessionId, tx);
      if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
      if (session.status !== 'AWAITING_PAYMENT')
        throw conflict(
          'SESSION_NOT_AWAITING_PAYMENT',
          'Bàn chưa yêu cầu thanh toán hoặc khách vừa gọi thêm',
        );
      if ((await this.sessions.findUnservedLines(sessionId, tx)).length > 0)
        throw conflict(
          'UNSERVED_LINES',
          'Còn món chưa phục vụ, phục vụ hoặc hủy trước khi kiểm đồ',
        ); // BR-E01
      if (
        input?.lineVersion !== undefined &&
        input.lineVersion !== session.lineVersion
      )
        throw conflict(
          'LINES_CHANGED',
          'Món của bàn vừa thay đổi. Đọc lại danh sách cho khách rồi xác nhận',
        );
      if (await this.hasPending(sessionId, tx))
        throw conflict('RETURN_PENDING', 'Còn đồ trả chờ quầy bia xác nhận'); // A5
      await this.sessions.markItemsChecked(sessionId, user.id, checkedAt, tx);
      await this.audit.record(
        {
          action: 'ITEMS_CHECKED',
          actorId: user.id,
          approverId, // BR-G04
          device,
          target: `session:${sessionId}`,
        },
        tx,
      );
    });
    this.gateway.emitToRooms(
      ['role:THU_NGAN', 'role:QUAN_CA'],
      'session.items_checked',
      { sessionId },
    );
    return { sessionId, checkedAt, checkedBy: user.fullName };
  }

  /** POST /return-requests/{id}/withdraw (A5): khách giữ lại đồ. */
  async withdraw(user: AuthUser, id: number, device?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const { line, request } = await this.lockRequest(id, tx);
      const resolvedAt = this.clock.now(); // BR-G10
      if (
        (await this.returns.resolve(
          id,
          { status: 'WITHDRAWN', resolvedAt },
          tx,
        )) === 0
      )
        throw conflict('RETURN_NOT_PENDING', 'Yêu cầu trả đã được xử lý');
      await this.audit.record(
        {
          action: 'RETURN_WITHDRAWN',
          actorId: user.id,
          device,
          target: `order_line:${line.id}`,
          before: { returnRequestId: id, quantity: request.quantity },
          reason: WITHDRAW_REASON,
        },
        tx,
      );
      return {
        id,
        status: 'WITHDRAWN' as const,
        sessionId: line.order.sessionId,
        lineId: line.id,
      };
    });

    this.gateway.notifyStation('BAR', 'return.resolved', result);
    this.gateway.emitToRoom(
      `session:${result.sessionId}`,
      'return.changed',
      result,
    );
    return result;
  }

  /**
   * POST /return-requests/{id}/confirm (bước 7, A4): quầy bia ghi số thực nhận ≤ số đã ghi.
   * Cộng vào qtyReturned (đơn vị thường) hoặc bottlesReturned (két), version + 1, lineVersion + 1 (BR-E05).
   */
  async confirm(
    user: AuthUser,
    id: number,
    input: ConfirmReturnInput,
    device?: string,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const { line, request } = await this.lockRequest(id, tx);
      this.assertOpen(line);
      // Yêu cầu ghi trước, hóa đơn có dòng này đã thu tiền trước khi quầy xác nhận: không đổi số tính tiền nữa.
      if (input.confirmedQty > 0)
        await this.assertNotBilled(line, tx, ' Ghi nhận 0 hoặc rút yêu cầu.'); // BR-E15
      if (input.confirmedQty > request.quantity)
        throw badRequest(
          'INVALID_RETURN_QUANTITY',
          `Số nhận ${input.confirmedQty} vượt số đã ghi ${request.quantity}`,
        ); // A4: chỉ nhận ít hơn hoặc bằng

      let change;
      try {
        change = applyReturn(line, unitOf(line), input.confirmedQty); // BR-C08, BR-E03, BR-E04
      } catch (e) {
        if (e instanceof LineQuantityError)
          throw badRequest('INVALID_RETURN_QUANTITY', e.message);
        throw e;
      }

      if (input.confirmedQty > 0) {
        if (
          (await this.returns.updateLineReturned(
            line.id,
            line.version,
            change,
            tx,
          )) === 0
        )
          throw conflict(
            'LINE_CHANGED',
            'Dòng món vừa thay đổi, tải lại danh sách',
          );
        await this.sessions.bumpLineVersion(line.order.sessionId, tx); // BR-E05: tạm tính cũ hết hiệu lực
      }
      if (
        (await this.returns.resolve(
          id,
          {
            status: 'CONFIRMED',
            confirmedQty: input.confirmedQty,
            confirmedById: user.id,
            resolvedAt: this.clock.now(),
          },
          tx,
        )) === 0
      )
        throw conflict('RETURN_NOT_PENDING', 'Yêu cầu trả đã được xử lý');

      // BR-G04, BR-G05: người ghi là người thực hiện, quầy bia là người xác nhận.
      await this.audit.record(
        {
          action: 'RETURN_CONFIRMED',
          actorId: request.requestedById,
          approverId: user.id,
          device,
          target: `order_line:${line.id}`,
          before: qtySnapshot(line),
          after: {
            ...qtySnapshot({ ...line, ...change }),
            returnRequestId: id,
            quantity: request.quantity,
            confirmedQty: input.confirmedQty,
          },
          reason: RETURN_REASON,
        },
        tx,
      );
      return {
        view: {
          id,
          status: 'CONFIRMED' as const,
          sessionId: line.order.sessionId,
          lineId: line.id,
          quantity: request.quantity,
          confirmedQty: input.confirmedQty,
          lineStatus: change.status,
        },
        requestedById: request.requestedById,
        qrToken: line.order.session.qrToken,
        statusChanged: change.status !== line.status,
      };
    });

    // Sau commit: người ghi (A4: báo khi nhận ít hơn), các máy đang mở phiên, các máy quầy bia khác, trang QR (BR-B12).
    const { view } = result;
    this.gateway.notifyUser(result.requestedById, 'return.resolved', view);
    this.gateway.emitToRoom(
      `session:${view.sessionId}`,
      'return.changed',
      view,
    );
    this.gateway.notifyStation('BAR', 'return.resolved', view);
    if (result.statusChanged)
      this.gateway.notifyQr(result.qrToken, 'line.status_changed', {
        lineId: view.lineId,
        status: view.lineStatus,
      });
    return view;
  }

  /**
   * BR-E15, BR-E08: dòng thuộc hóa đơn Trả một phần hoặc Đã thanh toán thì hóa đơn đó không đổi nữa,
   * nên không ghi trả đồ (cùng cách miễn tiền, hủy món ở CancelRequestService).
   */
  private async assertNotBilled(
    line: LockedLine,
    tx: DbTx,
    hint = '',
  ): Promise<void> {
    if ((await this.billedLines.lockedLineIds([line.id], tx)).includes(line.id))
      throw conflict(
        'LINE_BILLED',
        `${lineName(line)} thuộc hóa đơn đã thu tiền hoặc đang chờ xác nhận chuyển khoản, không nhận trả nữa (BR-E15).${hint}`,
      );
  }

  private async lockLine(lineId: number, tx: DbTx): Promise<LockedLine> {
    const line = await findLineLockingSession(
      this.orders,
      this.sessions,
      lineId,
      tx,
    );
    if (!line) throw new NotFoundException('Không tìm thấy dòng món');
    return line;
  }

  /** Khóa theo thứ tự dòng món → yêu cầu (cùng thứ tự với request) rồi kiểm còn Chờ xác nhận. */
  private async lockRequest(id: number, tx: DbTx) {
    const found = await this.returns.findById(id, tx);
    if (!found) throw new NotFoundException('Không tìm thấy yêu cầu trả');
    const line = await this.lockLine(found.orderLineId, tx);
    const request = await this.returns.findByIdForUpdate(id, tx);
    if (!request || request.status !== 'PENDING')
      throw conflict('RETURN_NOT_PENDING', 'Yêu cầu trả đã được xử lý');
    return { line, request };
  }

  private assertOpen(line: LockedLine) {
    if (!OPEN_SESSION.includes(line.order.session.status))
      throw conflict(
        'SESSION_NOT_OPEN',
        'Phiên đã thanh toán hoặc đã đóng, không ghi đồ trả được',
      );
  }
}
