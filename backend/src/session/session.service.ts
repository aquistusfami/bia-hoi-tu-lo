import { Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import { SessionRepository } from './session.repository.js';

// Mặt tiền (Façade) của module Phiên & order cho payment (TV4) và shift (TV1) gọi một chiều.
@Injectable()
export class SessionService implements OnModuleInit {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.realtime.registerQrVerifier((qrToken) => this.sessions.verifyQrToken(qrToken));
  }

  findById(sessionId: number, tx?: DbTx) {
    return this.sessions.findById(sessionId, tx);
  }

  // Hợp đồng cho module Thanh toán (nhom-eh-phan-tich-thiet-ke.md 6.2).
  async getForBilling(sessionId: number, tx: DbTx) {
    await this.sessions.findByIdForUpdate(sessionId, tx);
    const snapshot = await this.sessions.findOpenForBilling(sessionId, tx);
    if (!snapshot) throw new NotFoundException('Phiên phục vụ không tồn tại');
    return {
      id: snapshot.id,
      status: snapshot.status,
      lineVersion: snapshot.lineVersion,
      assignedStaffId: snapshot.assignedStaffId,
      lines: snapshot.orders.flatMap((o) =>
        o.lines.map((line) => ({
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

  // BR-E14: mọi hóa đơn của phiên đã thanh toán → phiên sang PAID, bàn vẫn giữ OCCUPIED tới khi khách rời.
  markPaid(sessionId: number, tx: DbTx) {
    return this.sessions.markPaid(sessionId, tx);
  }

  // Hợp đồng cho module Ca & đối soát (nhom-fg-phan-tich-thiet-ke.md 3.2).
  getOpenWorkForStaff(staffId: number, areaIds: number[], tx?: DbTx) {
    return this.sessions.findOpenByStaffAndAreas(staffId, areaIds, tx);
  }

  transferAssignedStaff(areaIds: number[], toStaffId: number, tx?: DbTx): Promise<number> {
    return this.sessions.transferAssignedStaff(areaIds, toStaffId, tx);
  }
}
