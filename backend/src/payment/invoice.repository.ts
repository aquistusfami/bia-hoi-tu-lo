import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { Invoice, InvoiceStatus, SplitMode } from '../generated/prisma/client.js';
import type { BilledLine } from './billing-calculator.js';
import type { InvoiceLineQty } from './invoice-math.js';

// Bảng invoice, invoice_line thuộc module payment (docs/05-co-so-du-lieu.md mục 3).
export type InvoiceWithLines = Invoice & { lines: InvoiceLineQty[] };

const withLines = {
  lines: {
    select: { orderLineId: true, quantity: true, amount: true, taxGroupId: true, name: true },
    orderBy: { orderLineId: 'asc' },
  },
} as const;

@Injectable()
export class InvoiceRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: number, tx: DbTx = this.prisma): Promise<InvoiceWithLines | null> {
    return tx.invoice.findUnique({ where: { id }, include: withLines });
  }

  /** Mọi hóa đơn của phiên, cũ trước mới sau. */
  findBySession(sessionId: number, tx: DbTx): Promise<InvoiceWithLines[]> {
    return tx.invoice.findMany({
      where: { sessionId },
      include: withLines,
      orderBy: { id: 'asc' },
    });
  }

  /** BR-D06: phiên còn hóa đơn Mở hoặc Trả một phần (đang thanh toán dở) thì không gộp. */
  findBlockingMerge(
    sessionIds: number[],
    tx: DbTx,
  ): Promise<{ code: string; status: InvoiceStatus } | null> {
    return tx.invoice.findFirst({
      where: { sessionId: { in: sessionIds }, status: { in: ['OPEN', 'PARTIALLY_PAID'] } },
      select: { code: true, status: true },
      orderBy: { id: 'asc' },
    });
  }

  /** BR-D05: chuyển mọi hóa đơn (kèm dòng hóa đơn và giao dịch) sang phiên còn lại. */
  async moveSession(fromSessionId: number, intoSessionId: number, tx: DbTx): Promise<number> {
    const { count } = await tx.invoice.updateMany({
      where: { sessionId: fromSessionId },
      data: { sessionId: intoSessionId },
    });
    return count;
  }

  /** BR-F05: hóa đơn chưa trả xong và giao dịch có phần chuyển khoản dư Chờ hoàn (BR-E09) của các phiên. */
  findUnsettledBySessions(sessionIds: number[], tx: DbTx = this.prisma) {
    return tx.invoice.findMany({
      where: {
        sessionId: { in: sessionIds },
        OR: [{ status: { in: ['OPEN', 'PARTIALLY_PAID'] } }, { payments: { some: { excessStatus: 'AWAITING_REFUND' } } }],
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        code: true,
        sessionId: true,
        status: true,
        payments: { where: { excessStatus: 'AWAITING_REFUND' }, select: { id: true, excessAmount: true } },
      },
    });
  }

  /** Lập hóa đơn Mở với dòng hóa đơn; basedOnLineVersion = lineVersion đang dùng (BR-E05). */
  create(
    data: {
      code: string;
      sessionId: number;
      basedOnLineVersion: number;
      splitMode?: SplitMode;
      assignedAmount?: number | null; // UC-E03 A1, A2: số phải trả của hóa đơn chia đều / theo số tiền
    },
    billed: BilledLine[],
    tx: DbTx,
  ): Promise<InvoiceWithLines> {
    return tx.invoice.create({
      data: {
        ...data,
        lines: {
          create: billed.map((b) => ({
            orderLineId: b.orderLineId,
            quantity: b.quantity,
            amount: b.amount,
          })),
        },
      },
      include: withLines,
    });
  }

  /** Lập lại dòng hóa đơn theo số mới (UC-E02 A7, BR-E05); tăng version để màn hình đang mở phải tải lại. */
  async saveLines(
    id: number,
    billed: BilledLine[],
    lineVersion: number,
    tx: DbTx,
    splitMode?: SplitMode, // UC-E03: đổi kiểu tách khi tách, gộp lại; bỏ trống thì giữ nguyên
    assignedAmount?: number | null,
  ): Promise<InvoiceWithLines> {
    await tx.invoiceLine.deleteMany({ where: { invoiceId: id } });
    return tx.invoice.update({
      where: { id },
      data: {
        ...(splitMode
          ? { splitMode, assignedAmount: assignedAmount ?? null }
          : {}),
        basedOnLineVersion: lineVersion,
        version: { increment: 1 },
        lines: {
          create: billed.map((b) => ({
            orderLineId: b.orderLineId,
            quantity: b.quantity,
            amount: b.amount,
          })),
        },
      },
      include: withLines,
    });
  }

  /** UC-E03 A4, BR-E07: xóa hóa đơn tách thừa khi gộp lại. Chỉ gọi cho hóa đơn Mở chưa có giao dịch nào. */
  async remove(id: number, tx: DbTx): Promise<void> {
    await tx.invoice.delete({ where: { id } }); // invoice_line xóa theo (onDelete: Cascade)
  }

  /** BR-E16: xóa hóa đơn Mở chưa có giao dịch nào của phiên. Hóa đơn từng có giao dịch, kể cả thất bại, thì giữ để đối chiếu. */
  async discardUnpaid(sessionId: number, tx: DbTx) {
    const rows = await tx.invoice.findMany({
      where: { sessionId, status: 'OPEN', payments: { none: {} } },
      select: { id: true, code: true, lines: { select: { orderLineId: true, quantity: true } } },
      orderBy: { id: 'asc' },
    });
    if (rows.length) await tx.invoice.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    return rows;
  }

  /**
   * Khóa lạc quan (BR-E12): tăng version khi đúng phiên bản client đang xem và hóa đơn chưa Đã thanh toán hay Thất thu.
   * false: người khác đã ghi trước (409 INVOICE_CHANGED).
   */
  async claimVersion(id: number, expected: number, tx: DbTx): Promise<boolean> {
    const { count } = await tx.invoice.updateMany({
      where: { id, version: expected, status: { notIn: ['PAID', 'WRITTEN_OFF'] } }, // BR-E15, BR-E16
      data: { version: { increment: 1 } },
    });
    return count === 1;
  }

  async bumpVersion(id: number, tx: DbTx): Promise<void> {
    await tx.invoice.update({
      where: { id },
      data: { version: { increment: 1 } },
    });
  }

  /** BR-E15, BR-G09: chốt thành tiền, nhóm thuế, tên từng dòng khi hóa đơn sang Đã thanh toán (#120). */
  async freezeLines(
    invoiceId: number,
    lines: { orderLineId: number; amount: number; taxGroupId: number; name: string | null }[],
    tx: DbTx,
  ): Promise<void> {
    for (const l of lines)
      await tx.invoiceLine.update({
        where: { invoiceId_orderLineId: { invoiceId, orderLineId: l.orderLineId } },
        data: { amount: l.amount, taxGroupId: l.taxGroupId, name: l.name },
      });
  }

  /** issuedAt chỉ ghi khi sang Đã thanh toán: thời điểm chọn thuế suất (BR-H02). */
  async setStatus(
    id: number,
    status: InvoiceStatus,
    issuedAt: Date | null,
    tx: DbTx,
  ): Promise<void> {
    await tx.invoice.update({
      where: { id },
      data: { status, ...(issuedAt ? { issuedAt } : {}) },
    });
  }

  /** UC-E04, BR-E13: ghi hoặc bỏ giảm giá của hóa đơn Mở; tăng version để màn hình khác tải lại (BR-E12). */
  setDiscount(
    id: number,
    data: { amount: number; reason: string | null; approvedById: number | null },
    tx: DbTx,
  ): Promise<InvoiceWithLines> {
    return tx.invoice.update({
      where: { id },
      data: {
        discountAmount: data.amount,
        discountReason: data.reason,
        discountApprovedById: data.approvedById,
        version: { increment: 1 },
      },
      include: withLines,
    });
  }

  /**
   * Hóa đơn chia đều / theo số tiền giữ số tiền đã chốt khi phiên có dòng mới (BR-E07): chỉ dời mốc dòng món
   * để hóa đơn không còn "cũ" (BR-E05), không lập lại dòng.
   */
  setBasedOnLineVersion(
    id: number,
    lineVersion: number,
    tx: DbTx,
  ): Promise<InvoiceWithLines> {
    return tx.invoice.update({
      where: { id },
      data: { basedOnLineVersion: lineVersion, version: { increment: 1 } },
      include: withLines,
    });
  }

  /** BR-E11, BR-E16: phiên có giao dịch thành công hoặc chuyển khoản Chờ xác nhận ở bất kỳ hóa đơn nào. */
  async hasPaymentActivity(sessionId: number, tx: DbTx = this.prisma): Promise<boolean> {
    const n = await tx.payment.count({ where: { invoice: { sessionId }, status: { in: ['PENDING', 'SUCCEEDED'] } } });
    return n > 0;
  }

  /**
   * BR-E08: trong orderLineIds, các dòng thuộc hóa đơn đã có giao dịch thành công (Trả một phần, Đã thanh toán,
   * hoặc có giao dịch SUCCEEDED, kể cả hóa đơn thất thu đã thu được một phần).
   * BR-E11: cả hóa đơn đang có chuyển khoản Chờ xác nhận, vì số khách chuyển phải khớp số phải trả; xác nhận
   * hoặc báo thất bại trước rồi mới hủy, miễn được (tránh kẹt hóa đơn chia, review #141).
   */
  async findBilledLineIds(orderLineIds: number[], tx: DbTx = this.prisma): Promise<number[]> {
    if (!orderLineIds.length) return [];
    const rows = await tx.invoiceLine.findMany({
      where: {
        orderLineId: { in: orderLineIds },
        invoice: {
          OR: [
            { status: { in: ['PARTIALLY_PAID', 'PAID'] } },
            { payments: { some: { status: { in: ['SUCCEEDED', 'PENDING'] } } } },
          ],
        },
      },
      select: { orderLineId: true },
      distinct: ['orderLineId'],
    });
    return rows.map((r) => r.orderLineId);
  }

  /** BR-E14: mọi hóa đơn của phiên đã thanh toán; hóa đơn không còn món (giữ lại vì có giao dịch thất bại) thì không tính. */
  async allPaidForSession(sessionId: number, tx: DbTx): Promise<boolean> {
    const unpaid = await tx.invoice.count({
      where: { sessionId, status: { not: 'PAID' }, lines: { some: {} } },
    });
    return unpaid === 0;
  }

  /** UC-H01 A4: hóa đơn Đã thanh toán có thời điểm lập trong [start, end). */
  findPaidIssuedBetween(start: Date, end: Date): Promise<InvoiceWithLines[]> {
    return this.prisma.invoice.findMany({
      where: { status: 'PAID', issuedAt: { gte: start, lt: end } },
      include: withLines,
      orderBy: { id: 'asc' },
    });
  }
}
