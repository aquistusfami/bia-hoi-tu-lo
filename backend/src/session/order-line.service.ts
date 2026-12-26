import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { OrderLineStatus, PrepStation } from '../generated/prisma/client.js';
import { CancelRequestRepository } from './cancel-request.repository.js';
import type { LineQty } from './line-quantities.js';
import { OrderRepository } from './order.repository.js';
import { SessionRepository } from './session.repository.js';

export type StationLineAction = 'START' | 'READY' | 'UNDO_READY';

// BR-B08, BR-C01, BR-C04: hủy món đã làm không trừ số đã chuẩn bị.
export function undoableQty(line: LineQty): number {
  return line.qtyPrepared > line.qtyOrdered - line.qtyCancelled ? 0 : line.qtyPrepared - line.qtyServed;
}

// Dịch vụ dòng món thuộc module session: cung cấp đọc/cập nhật cho dispatch, payment và màn hình UC-B04.
@Injectable()
export class OrderLineService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrderRepository,
    private readonly sessions: SessionRepository,
    private readonly clock: ClockService,
    private readonly currentShift: CurrentShift,
    private readonly cancelRequests: CancelRequestRepository,
  ) {}

  findByIds(lineIds: number[], tx?: DbTx) {
    return this.orders.findLinesByIds(lineIds, tx);
  }

  findByStation(station: PrepStation, statuses: OrderLineStatus[] = ['SENT', 'IN_PROGRESS'], tx?: DbTx) {
    return this.orders.findByStation(station, statuses, tx);
  }

  async findStationReadyLines(station: PrepStation) {
    const lines = await this.orders.findStationReadyLines(station);
    return lines.filter((line) => undoableQty(line) > 0);
  }

  // UC-B02 / BR-B08, BR-C01: báo xong hoặc sửa số lượng báo nhầm.
  async applyStationStatus(lineId: number, action: StationLineAction, qtyPreparedDelta?: number, tx?: DbTx, seenPrepared?: number) {
    const run = async (db: DbTx) => {
      const line = await this.orders.findLineWithOrderForUpdate(lineId, db);
      if (!line) throw new NotFoundException('Dòng món không tồn tại');

      if (line.order.session.status === 'CLOSED') {
        throw new BadRequestException('Phiên phục vụ đã đóng');
      }

      if (action === 'UNDO_READY') {
        const available = undoableQty(line);
        if (available <= 0) {
          if (line.qtyPrepared > line.qtyServed) {
            throw new ConflictException('Không thể sửa số lượng vì đã hủy món sau khi làm xong');
          }
          throw new ConflictException(line.qtyServed > 0 ? 'Đã mang ra hết phần báo xong' : 'Chưa có phần nào báo xong');
        }
        if (line.status !== 'IN_PROGRESS' && line.status !== 'READY') {
          throw new ConflictException('Chỉ sửa được món đang làm hoặc sẵn sàng');
        }
        if (await this.cancelRequests.countOpenForLine(lineId, db)) {
          throw new ConflictException('Dòng món đang có yêu cầu hủy chờ xử lý');
        }
        // Hai máy cùng sửa một lần báo nhầm: máy sau phải xem số mới rồi mới bấm tiếp.
        if (seenPrepared !== undefined && seenPrepared !== line.qtyPrepared) {
          throw new ConflictException('Số đã báo xong vừa thay đổi, xem lại rồi bấm tiếp');
        }
        const quantity = qtyPreparedDelta ?? available;
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > available) {
          throw new BadRequestException(`Số lượng đưa về Đang làm phải trong khoảng 1..${available}`);
        }
        const updated = await this.orders.updateStationStatus(
          lineId,
          {
            status: 'IN_PROGRESS',
            qtyPrepared: line.qtyPrepared - quantity,
            readyAt: quantity < available ? line.readyAt : null,
          },
          db,
        );
        return { ...updated, before: { status: line.status, qtyPrepared: line.qtyPrepared } };
      }

      if (line.status === 'NOT_SENT') {
        throw new BadRequestException('Dòng món chưa được gửi bếp/quầy');
      }
      if (line.status === 'READY' || line.status === 'SERVED' || line.status === 'CANCELLED' || line.status === 'RETURNED') {
        throw new ConflictException(`Không thể chuyển trạng thái từ ${line.status} (BR-B08)`);
      }

      const effectiveQty = line.qtyOrdered - line.qtyCancelled;
      if (effectiveQty <= 0) {
        throw new ConflictException('Dòng món đã bị hủy toàn bộ');
      }

      if (action === 'START') {
        if (line.status !== 'SENT') {
          throw new ConflictException('Dòng món đã ở trạng thái Đang làm');
        }
        return this.orders.updateStationStatus(
          lineId,
          { status: 'IN_PROGRESS', qtyPrepared: line.qtyPrepared },
          db,
        );
      }

      // action === 'READY': cho phép từ SENT (A3 làm nhanh) hoặc IN_PROGRESS (luồng chính / A1 từng phần).
      const remaining = effectiveQty - line.qtyPrepared;
      if (remaining <= 0) {
        throw new BadRequestException('Dòng món đã chuẩn bị đủ số lượng');
      }
      const delta = qtyPreparedDelta ?? remaining;
      if (!Number.isInteger(delta) || delta <= 0 || delta > remaining) {
        throw new BadRequestException(`Số lượng hoàn thành phải trong khoảng 1..${remaining}`);
      }

      const nextPrepared = line.qtyPrepared + delta;
      const nextStatus: OrderLineStatus = nextPrepared >= effectiveQty ? 'READY' : 'IN_PROGRESS';

      return this.orders.updateStationStatus(
        lineId,
        {
          status: nextStatus,
          qtyPrepared: nextPrepared,
          readyAt: this.clock.now(),
        },
        db,
      );
    };

    return tx ? run(tx) : this.prisma.$transaction(run);
  }

  findOverdueLines(cutoffDate: Date, tx?: DbTx) {
    return this.orders.findOverdueLines(cutoffDate, tx);
  }

  // UC-B04 (NV12): danh sách dòng món sẵn sàng chờ mang ra theo khu vực phụ trách của nhân viên.
  async findReadyLines(user: AuthUser, areaId?: number) {
    let areaIds: number[] | undefined = areaId !== undefined ? [areaId] : undefined;
    if (user.role !== 'QUAN_CA') {
      // BR-F01, BR-F02 (#126): phục vụ chỉ xem món chờ mang của khu được giao trong ca.
      // Ca không nhận khu vực nào thì giữ cách cũ (xem mọi khu), cùng cách bàn giao ca (#125).
      const shift = await this.currentShift.require(user.id);
      if (shift.areaIds.length > 0) {
        if (areaId !== undefined && !shift.areaIds.includes(areaId))
          throw new ForbiddenException('Khu vực này không thuộc ca của bạn (BR-F02)');
        areaIds ??= shift.areaIds;
      }
    }

    // BR-B09: đã chuyển bàn sang khu khác thì người phụ trách phiên vẫn phải thấy món chờ mang.
    const lines = await this.orders.findReadyLines(areaIds, areaId === undefined ? user.id : undefined);
    return lines
      .filter((l) => {
        const effectiveQty = l.qtyOrdered - l.qtyCancelled;
        return l.qtyPrepared > l.qtyServed && l.qtyServed < effectiveQty;
      })
      .map((l) => ({
        id: l.id,
        orderId: l.orderId,
        sessionId: l.order.sessionId,
        assignedStaffId: l.order.session.assignedStaffId,
        tables: l.order.session.tables.map((t) => ({ id: t.table.id, code: t.table.code, areaId: t.table.areaId })),
        menuItemName: l.saleUnit.menuItem.name,
        saleUnitName: l.saleUnit.name,
        station: l.saleUnit.menuItem.station,
        qtyOrdered: l.qtyOrdered,
        qtyCancelled: l.qtyCancelled,
        qtyPrepared: l.qtyPrepared,
        qtyServed: l.qtyServed,
        qtyReadyToServe: l.qtyPrepared - l.qtyServed,
        version: l.version, // UC-C01 A5: máy phục vụ gửi lại đúng bản đang xem
        status: l.status,
        readyAt: l.readyAt,
        note: l.note,
      }));
  }

  // UC-B03 / BR-B10: các dòng đã gửi chưa bắt đầu làm của một món vừa báo hết.
  findSentNotStartedByMenuItem(menuItemId: number, tx?: DbTx) {
    return this.orders.findSentNotStartedByMenuItem(menuItemId, tx);
  }

  // BR-B05: các dòng đã gửi nhưng chưa gắn phiếu bếp/quầy để đối soát sau sự cố/khởi động lại.
  findSubmittedLinesMissingPrepTicket(tx?: DbTx) {
    return this.orders.findSubmittedLinesMissingPrepTicket(tx);
  }

  attachPrepTicket(lineIds: number[], prepTicketId: number, tx: DbTx) {
    return this.orders.attachPrepTicket(lineIds, prepTicketId, tx);
  }

  // Hợp đồng cho module Thanh toán (BR-E01, BR-E05).
  findSentNotServed(sessionId: number, tx?: DbTx) {
    return this.orders.findSentNotServed(sessionId, tx);
  }

  async getLineVersion(sessionId: number, tx?: DbTx): Promise<number> {
    const session = await this.sessions.findById(sessionId, tx);
    if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
    return session.lineVersion;
  }
}
