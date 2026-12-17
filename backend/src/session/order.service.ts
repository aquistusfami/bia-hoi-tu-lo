import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { DomainEventBus } from '../common/domain-event.bus.js';
import { isUniqueViolation, PrismaService } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import { OrderRepository } from './order.repository.js';
import { SessionRepository } from './session.repository.js';

export interface DraftLineInput {
  saleUnitId: number;
  qtyOrdered: number;
  note?: string | null;
}

export interface SubmitOrderInput {
  orderId?: number;
  lines?: DraftLineInput[];
  confirmedReadBack: boolean;
  requestKey: string;
}

// UC-B01 ★ (NV03, NV04, NV05, NV09): gọi món, gọi thêm và gửi bếp/quầy không trùng lặp.
@Injectable()
export class OrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionRepository,
    private readonly orders: OrderRepository,
    private readonly catalog: CatalogService,
    private readonly clock: ClockService,
    private readonly events: DomainEventBus,
    private readonly realtime: RealtimeGateway,
    private readonly currentShift: CurrentShift,
  ) {}

  async getOpenSessionsForStaff(user: AuthUser) {
    await this.currentShift.require(user.id);
    const shift = await this.currentShift.findOpen(user.id);
    const areaIds = shift?.areaIds ?? [];
    const sessions = await this.sessions.findOpenByStaffAndAreas(user.id, areaIds);
    return sessions.map((session) => ({
      id: session.id,
      status: session.status,
      tables: session.tables.map((entry) => ({
        id: entry.table.id,
        code: entry.table.code,
        areaId: entry.table.areaId,
      })),
      qrToken: session.qrToken,
    }));
  }

  // Bước 1–2 (UC-B01): chỉ đọc thông tin phiên và lịch sử order, không đổi trạng thái phiên hay tạm tính.
  async getSessionOrders(sessionId: number) {
    const session = await this.sessions.findById(sessionId);
    if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
    if (session.status === 'CLOSED') {
      throw new BadRequestException('Phiên đã đóng, không thể gọi món (BR-B01)');
    }
    const orders = await this.orders.findSessionOrders(sessionId);
    return { session, orders };
  }

  // Bước 4–5: thêm dòng món vào order nháp (Chưa gửi) của riêng nhân viên đang thao tác (BR-B07).
  async addDraftLine(sessionId: number, input: DraftLineInput, user: AuthUser) {
    if (input.qtyOrdered <= 0) {
      throw new BadRequestException('Số lượng phải lớn hơn 0 (BR-B02)');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx);

      const session = await this.sessions.findByIdForUpdate(sessionId, tx);
      if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
      if (session.status === 'CLOSED') {
        throw new BadRequestException('Phiên đã đóng, không thể gọi món (BR-B01)');
      }

      const saleUnit = await this.catalog.getSaleUnitForOrder(input.saleUnitId, tx);
      if (!saleUnit.menuItem.active || saleUnit.menuItem.soldOut) {
        throw new ConflictException(`Món "${saleUnit.menuItem.name}" vừa hết hoặc ngừng bán (BR-B03)`);
      }

      const draft =
        (await this.orders.findDraftOrder(sessionId, user.id, tx)) ??
        (await this.orders.createDraftOrder(sessionId, user.id, tx));

      // BR-B02, BR-G09: khóa đơn giá theo bảng giá tại thời điểm gọi.
      return this.orders.addDraftLine(
        draft.id,
        {
          saleUnitId: saleUnit.id,
          unitPrice: saleUnit.price,
          qtyOrdered: input.qtyOrdered,
          note: input.note,
        },
        tx,
      );
    });
  }

  // Bước 6: sửa số lượng/ghi chú của dòng đang ở trạng thái Chưa gửi (BR-B04).
  async updateDraftLine(lineId: number, input: { qtyOrdered?: number; note?: string | null }, user: AuthUser) {
    if (input.qtyOrdered !== undefined && input.qtyOrdered <= 0) {
      throw new BadRequestException('Số lượng phải lớn hơn 0, hãy xóa dòng nếu không gọi nữa');
    }

    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx);

      const line = await this.orders.findLineWithOrderForUpdate(lineId, tx);
      if (!line) throw new NotFoundException('Dòng món không tồn tại');
      if (line.status !== 'NOT_SENT') {
        throw new BadRequestException('Chỉ sửa tự do dòng món ở trạng thái Chưa gửi (BR-B04)');
      }
      if (line.order.session.status === 'CLOSED') {
        throw new BadRequestException('Phiên đã đóng');
      }

      if (input.qtyOrdered !== undefined && input.qtyOrdered > line.qtyOrdered) {
        const unit = await this.catalog.getSaleUnitForOrder(line.saleUnitId, tx);
        if (!unit.menuItem.active || unit.menuItem.soldOut) {
          throw new ConflictException(`Món "${unit.menuItem.name}" vừa hết hoặc ngừng bán (BR-B03)`);
        }
      }

      return this.orders.updateDraftLine(lineId, input, tx);
    });
  }

  // Bước 6: xóa tự do dòng đang ở trạng thái Chưa gửi (BR-B04, BR-C07).
  async deleteDraftLine(lineId: number, user: AuthUser) {
    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx);

      const line = await this.orders.findLineWithOrderForUpdate(lineId, tx);
      if (!line) throw new NotFoundException('Dòng món không tồn tại');
      if (line.status !== 'NOT_SENT') {
        throw new BadRequestException('Không được xóa dòng món đã gửi bếp/quầy (BR-C07)');
      }

      await this.orders.deleteDraftLine(lineId, line.orderId, tx);
      return { deleted: true, lineId };
    });
  }

  // Bước 8–11 (UC-B01): gửi order kèm Idempotency-Key (BR-B06), cập nhật phiên (BR-B01, BR-E05), phát sự kiện sau commit.
  async submitOrder(sessionId: number, input: SubmitOrderInput, user: AuthUser) {
    if (!input.confirmedReadBack) {
      throw new BadRequestException('Cần xác nhận đã đọc lại order cho khách trước khi gửi (BR-B04)');
    }
    const requestKey = input.requestKey.trim();
    if (!requestKey) {
      throw new BadRequestException('Thiếu mã chống trùng Idempotency-Key (BR-B06)');
    }

    // BR-B06, BR-B07: mã trùng chỉ đại diện cho lần gửi của chính nhân viên trên đúng phiên.
    const reuse = (order: NonNullable<Awaited<ReturnType<OrderRepository['findByRequestKey']>>>) => {
      if (order.sessionId !== sessionId || order.sentById !== user.id || (input.orderId != null && input.orderId !== order.id)) {
        throw new ConflictException('Mã gửi đã được dùng cho order khác');
      }
      return { order, reused: true };
    };
    const alreadySent = await this.orders.findByRequestKey(requestKey);
    if (alreadySent) return reuse(alreadySent);

    const now = this.clock.now();
    let committed: {
      order: NonNullable<Awaited<ReturnType<OrderRepository['findById']>>>;
      tableIds: number[];
      areaIds: number[];
      qrToken: string;
    };

    try {
      committed = await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx);

        const session = await this.sessions.findByIdForUpdate(sessionId, tx);
        if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
        if (session.status === 'CLOSED') {
          throw new BadRequestException('Phiên đã đóng, không thể gửi order (BR-B01)');
        }

        // Kiểm tra lại trong giao dịch trường hợp hai request cùng lúc.
        const duplicateInTx = await this.orders.findByRequestKey(requestKey, tx);
        if (duplicateInTx) {
          return {
            order: duplicateInTx,
            tableIds: session.tables.map((t) => t.table.id),
            areaIds: [...new Set(session.tables.map((t) => t.table.areaId))],
            qrToken: session.qrToken,
            __reused: true as const,
          };
        }

        let savedOrder: NonNullable<Awaited<ReturnType<OrderRepository['findById']>>>;

        if (input.lines && input.lines.length > 0) {
          const preparedLines: { saleUnitId: number; unitPrice: number; qtyOrdered: number; note?: string | null }[] = [];
          for (const item of input.lines) {
            if (item.qtyOrdered <= 0) {
              throw new BadRequestException('Số lượng mỗi món phải > 0 (BR-B02)');
            }
            const unit = await this.catalog.getSaleUnitForOrder(item.saleUnitId, tx);
            if (!unit.menuItem.active || unit.menuItem.soldOut) {
              throw new ConflictException(`Món "${unit.menuItem.name}" vừa hết, vui lòng bỏ hoặc đổi món khác (BR-B03)`);
            }
            preparedLines.push({
              saleUnitId: unit.id,
              unitPrice: unit.price,
              qtyOrdered: item.qtyOrdered,
              note: item.note ?? null,
            });
          }

          savedOrder = await this.orders.createAndSubmitOrder(
            {
              sessionId,
              createdById: user.id,
              sentById: user.id,
              sentAt: now,
              requestKey,
              lines: preparedLines,
            },
            tx,
          );
        } else {
          const draft = input.orderId
            ? await this.orders.findById(input.orderId, tx)
            : await this.orders.findDraftOrder(sessionId, user.id, tx);

          if (!draft || draft.sessionId !== sessionId || draft.createdById !== user.id || draft.sentAt !== null) {
            throw new NotFoundException('Không tìm thấy order nháp hợp lệ để gửi');
          }
          const notSentLines = draft.lines.filter((l) => l.status === 'NOT_SENT');
          if (notSentLines.length === 0) {
            throw new BadRequestException('Order chưa có dòng món nào để gửi');
          }

          const lineUpdates: { id: number; qtyOrdered: number; unitPrice: number }[] = [];
          for (const line of notSentLines) {
            const unit = await this.catalog.getSaleUnitForOrder(line.saleUnitId, tx);
            if (!unit.menuItem.active || unit.menuItem.soldOut) {
              throw new ConflictException(`Món "${unit.menuItem.name}" vừa hết, vui lòng xóa hoặc đổi món khác (BR-B03)`);
            }
            lineUpdates.push({ id: line.id, qtyOrdered: line.qtyOrdered, unitPrice: line.unitPrice });
          }

          savedOrder = await this.orders.submitExistingDraft(draft.id, user.id, now, requestKey, lineUpdates, tx);
        }

        // BR-B01 & BR-E05: tăng lineVersion; nếu phiên đang Chờ thanh toán hoặc Đã thanh toán thì đưa về Đang phục vụ.
        const returnToServing = session.status === 'AWAITING_PAYMENT' || session.status === 'PAID';
        const updatedSession = await this.sessions.applyOrderSentUpdate(sessionId, returnToServing, tx);

        return {
          order: savedOrder,
          tableIds: updatedSession.tables.map((t) => t.table.id),
          areaIds: [...new Set(updatedSession.tables.map((t) => t.table.areaId))],
          qrToken: updatedSession.qrToken,
        };
      });
    } catch (err) {
      if (isUniqueViolation(err, 'request_key')) {
        const existing = await this.orders.findByRequestKey(requestKey);
        if (existing) return reuse(existing);
      }
      throw err;
    }

    if ('__reused' in committed) {
      return reuse(committed.order);
    }

    // Bước 10–11: chỉ phát sự kiện sau khi giao dịch CSDL đã commit thành công.
    this.events.publish('order.sent', {
      orderId: committed.order.id,
      sessionId,
      tableIds: committed.tableIds,
      areaIds: committed.areaIds,
      lineIds: committed.order.lines.map((l) => l.id),
      sentAt: committed.order.sentAt ?? now,
      sentById: user.id,
    });

    // BR-E05: báo các màn thanh toán sau khi tăng phiên bản dòng món.
    this.realtime.emitToRooms(['role:THU_NGAN', 'role:QUAN_CA', 'role:PHUC_VU'], 'session.order_added', { sessionId });

    // BR-B12: cập nhật trang QR theo dõi tại bàn (không chứa thông tin cá nhân khách/nhân viên).
    this.realtime.notifyQr(committed.qrToken, 'order.sent', {
      orderId: committed.order.id,
      lines: committed.order.lines.map((l) => ({
        id: l.id,
        menuItemName: l.saleUnit.menuItem.name,
        saleUnitName: l.saleUnit.name,
        qtyOrdered: l.qtyOrdered,
        status: l.status,
      })),
    });

    return { order: committed.order, reused: false };
  }
}
