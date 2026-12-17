import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { Payment, PaymentMethod, PaymentStatus } from '../generated/prisma/client.js';
import type { Allocation } from './billing-calculator.js';

// Bảng payment thuộc module payment. Không lưu số thẻ, số tài khoản (BR-G08): chỉ có reference.
// Mọi số đã thu chỉ cộng allocatedAmount của giao dịch SUCCEEDED (BR-E09, #53).

export interface NewPayment {
  invoiceId: number;
  shiftId: number;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  allocatedAmount: number;
  tenderedAmount?: number | null;
  changeAmount?: number | null;
  reference?: string | null;
  requestKey: string;
  paidAt: Date;
}

@Injectable()
export class PaymentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async markRefunded(id: number, input: { refundRef: string; reason: string }, tx: DbTx) {
    const [payment] = await tx.payment.updateManyAndReturn({
      where: { id, method: 'BANK_TRANSFER', status: 'SUCCEEDED', excessStatus: 'AWAITING_REFUND', excessAmount: { gt: 0 } },
      data: { excessStatus: 'REFUNDED', excessRefundRef: input.refundRef, excessRefundReason: input.reason },
      select: { id: true, excessAmount: true },
    });
    return payment;
  }

  pendingExcess() {
    return this.prisma.payment.findMany({
      where: { method: 'BANK_TRANSFER', status: 'SUCCEEDED', excessStatus: 'AWAITING_REFUND', excessAmount: { gt: 0 } },
      select: { id: true, amount: true, excessAmount: true, resolvedAt: true, invoice: { select: { code: true } } },
      orderBy: { id: 'asc' },
    });
  }

  findByRequestKey(requestKey: string, tx: DbTx = this.prisma): Promise<Payment | null> {
    return tx.payment.findUnique({ where: { requestKey } });
  }

  findById(id: number, tx: DbTx = this.prisma): Promise<Payment | null> {
    return tx.payment.findUnique({ where: { id } });
  }

  findByInvoice(invoiceId: number, tx: DbTx = this.prisma): Promise<Payment[]> {
    return tx.payment.findMany({ where: { invoiceId }, orderBy: { id: 'asc' } });
  }

  /** UC-F03: mọi giao dịch của ca thu ngân kèm hóa đơn (BR-F06, BR-F08). */
  /** Giao dịch tạo trong ca hoặc tính tiền vào ca (chuyển khoản xác nhận ở ca khác, BR-F09). */
  findForShiftLedger(shiftId: number, tx: DbTx = this.prisma) {
    return tx.payment.findMany({
      where: { OR: [{ shiftId }, { settledShiftId: shiftId }] },
      orderBy: { id: 'asc' },
      include: { invoice: { select: { id: true, code: true, discountAmount: true, discountReason: true } } },
    });
  }

  /** Khóa hàng giao dịch trong tx (xác nhận/hủy chuyển khoản đồng thời, UC-E02 A1). */
  async findByIdForUpdate(id: number, tx: DbTx): Promise<Payment | null> {
    await tx.$queryRaw`SELECT id FROM payment WHERE id = ${id} FOR UPDATE`;
    return tx.payment.findUnique({ where: { id } });
  }

  /** Số đã thu của hóa đơn: tổng phần phân bổ của giao dịch thành công (BR-E08, BR-E09). */
  async sumAllocated(invoiceId: number, tx: DbTx = this.prisma): Promise<number> {
    const r = await tx.payment.aggregate({
      where: { invoiceId, status: 'SUCCEEDED' },
      _sum: { allocatedAmount: true },
    });
    return r._sum.allocatedAmount ?? 0;
  }

  /** BR-D05: tổng phần đã thu của mọi hóa đơn thuộc phiên (giao dịch thành công). */
  async sumAllocatedBySession(sessionId: number, tx: DbTx): Promise<number> {
    const r = await tx.payment.aggregate({
      where: { status: 'SUCCEEDED', invoice: { sessionId } },
      _sum: { allocatedAmount: true },
    });
    return r._sum.allocatedAmount ?? 0;
  }

  /** BR-D06: còn giao dịch chuyển khoản chờ xác nhận của các phiên. */
  countPendingForSessions(sessionIds: number[], tx: DbTx): Promise<number> {
    return tx.payment.count({
      where: { status: 'PENDING', invoice: { sessionId: { in: sessionIds } } },
    });
  }

  create(data: NewPayment, tx: DbTx): Promise<Payment> {
    return tx.payment.create({ data: { ...data, excessAmount: 0 } });
  }

  /** Chuyển khoản về: số thực nhận, phần phân bổ, phần dư Chờ hoàn (BR-E09). */
  markSucceeded(
    id: number,
    received: number,
    alloc: Allocation,
    paidAt: Date,
    settledShiftId: number | null,
    tx: DbTx,
  ): Promise<Payment> {
    return tx.payment.update({
      where: { id },
      data: {
        status: 'SUCCEEDED',
        amount: received,
        allocatedAmount: alloc.allocated,
        excessAmount: alloc.excess,
        excessStatus: alloc.excess > 0 ? 'AWAITING_REFUND' : null,
        paidAt,
        resolvedAt: paidAt,
        settledShiftId, // BR-F09
      },
    });
  }

  markFailed(id: number, resolvedAt: Date, tx: DbTx): Promise<Payment> {
    return tx.payment.update({ where: { id }, data: { status: 'FAILED', resolvedAt } });
  }

  /** Chuyển khoản còn Chờ xác nhận từ trước mốc (quá P08, BR-E11). */
  findPendingBefore(time: Date): Promise<Payment[]> {
    return this.prisma.payment.findMany({
      where: { status: 'PENDING', paidAt: { lt: time } },
      orderBy: { paidAt: 'asc' },
    });
  }
}
