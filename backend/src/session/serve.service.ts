import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentShift } from '../common/current-shift.js';
import { PrismaService } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import type {
  OrderLineStatus,
  SessionStatus,
} from '../generated/prisma/client.js';
import {
  applyServe,
  LineQuantityError,
  qtyServable,
} from './line-quantities.js';
import { findLineLockingSession } from './lock-line.js';
import { OrderRepository } from './order.repository.js';
import type { ServeInput } from './serve.schemas.js';
import {
  ServiceLineRepository,
  type ServeLine,
} from './service-line.repository.js';
import { SessionRepository } from './session.repository.js';

/** Dòng chờ phục vụ trên màn hình phục vụ (UC-C01 bước 6, 19). */
export interface ServeLineView {
  lineId: number;
  orderId: number;
  menuItemName: string;
  saleUnitName: string;
  status: OrderLineStatus;
  qtyOrdered: number;
  qtyPrepared: number;
  qtyServed: number;
  qtyCancelled: number;
  qtyServable: number;
  version: number;
}

/** Phiên còn phục vụ được: Đang phục vụ, Chờ thanh toán (mục 4.1 bước 13). */
const OPEN_SESSION: SessionStatus[] = ['SERVING', 'AWAITING_PAYMENT'];

const conflict = (code: string, message: string) =>
  new ConflictException({ code, message });

export function serveLineView(l: ServeLine): ServeLineView {
  return {
    lineId: l.id,
    orderId: l.orderId,
    menuItemName: l.saleUnit.menuItem.name,
    saleUnitName: l.saleUnit.name,
    status: l.status,
    qtyOrdered: l.qtyOrdered,
    qtyPrepared: l.qtyPrepared,
    qtyServed: l.qtyServed,
    qtyCancelled: l.qtyCancelled,
    qtyServable: qtyServable(l),
    version: l.version,
  };
}

// UC-C01 Phục vụ món (docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 4.1, seq_design_c01.puml).
@Injectable()
export class ServeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lines: ServiceLineRepository,
    private readonly orders: OrderRepository,
    private readonly sessions: SessionRepository,
    private readonly gateway: RealtimeGateway,
    private readonly currentShift: CurrentShift,
  ) {}

  /** GET /sessions/{id}/serve-lines (bước 3–6): dòng còn qtyServable > 0 (BR-C01). */
  async listServable(sessionId: number): Promise<ServeLineView[]> {
    const lines = await this.lines.findServeLines(sessionId);
    return lines.map(serveLineView);
  }

  /** POST /order-lines/{id}/serve (bước 11–19), một giao dịch; sự kiện realtime chỉ phát sau commit. */
  async serve(
    user: AuthUser,
    lineId: number,
    input: ServeInput,
  ): Promise<ServeLineView> {
    const { view, sessionId, qrToken, station } = await this.prisma.$transaction(
      async (tx) => {
        await this.currentShift.require(user.id, tx); // 12: BR-F01, chưa nhận ca 403

        // 13: khóa phiên rồi khóa dòng (#108)
        const line = await findLineLockingSession(
          this.orders,
          this.sessions,
          lineId,
          tx,
        );
        if (!line) throw new NotFoundException('Không tìm thấy dòng món');
        const session = line.order.session;
        if (!OPEN_SESSION.includes(session.status))
          throw conflict(
            'SESSION_NOT_OPEN',
            'Phiên đã thanh toán hoặc đã đóng, không phục vụ thêm được',
          );
        if (line.version !== input.version)
          throw conflict(
            'LINE_CHANGED',
            'Dòng món vừa thay đổi, tải lại danh sách', // A5
          );

        let change;
        try {
          change = applyServe(line, input.quantity); // 14: BR-C01, BR-C02
        } catch (e) {
          if (e instanceof LineQuantityError)
            throw new BadRequestException({
              code: 'INVALID_SERVE_QUANTITY',
              message: e.message,
            }); // A2
          throw e;
        }

        const count = await this.lines.updateQuantities(
          lineId,
          input.version,
          change,
          tx,
        ); // 15
        if (count === 0)
          throw conflict(
            'LINE_CHANGED',
            'Dòng món vừa thay đổi, tải lại danh sách',
          ); // A5
        await this.sessions.bumpLineVersion(session.id, tx); // 16: BR-E05

        return {
          view: serveLineView({
            ...line,
            ...change,
            version: input.version + 1,
          }),
          sessionId: session.id,
          qrToken: session.qrToken,
          station: line.saleUnit.menuItem.station,
        };
      },
    );

    // 17–18: sau commit. Trang QR không có thông tin cá nhân (BR-B12).
    this.gateway.emitToRoom(`session:${sessionId}`, 'line.served', view);
    this.gateway.notifyStation(station, 'line.served', { lineId: view.lineId }); // món đã mang ra thì bếp/quầy không còn sửa báo nhầm (BR-B08)
    this.gateway.notifyQr(qrToken, 'line.status_changed', {
      lineId: view.lineId,
      status: view.status,
      qtyServed: view.qtyServed,
    });
    return view;
  }
}
