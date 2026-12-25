import { ConflictException, Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CredentialsService } from '../auth/credentials.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { SessionClosingService } from '../session/session-closing.service.js';
import { coverage, invoiceCode, uncoveredLines } from './invoice-math.js';
import { InvoiceRepository, type InvoiceWithLines } from './invoice.repository.js';
import { conflict, InvoiceService } from './invoice.service.js';
import { PaymentRepository } from './payment.repository.js';
import { type BillingSnapshot, SESSION_BILLING, type SessionBilling } from './ports.js';

export interface WriteOffInput {
  supervisorId: number;
  pin: string;
  reason: string;
  /** Số còn phải trả thu ngân đang thấy và quản ca duyệt; khác số tính lại trong giao dịch thì 409 (BR-E12). */
  expectedAmount: number;
}

export interface WriteOffResult {
  sessionId: number;
  writtenOffAmount: number;
  invoices: { id: number; code: string; amountDue: number; paid: number; writtenOff: number }[];
  tableIds: number[];
}

/**
 * UC-F04 A3 / UC-E02 A9 (BR-E16): khách bỏ về không trả. Quản ca duyệt bằng PIN (UC-G04), hệ thống ghi sự cố,
 * chuyển mọi hóa đơn chưa trả xong của phiên sang Thất thu và đóng phiên với khoản thất thu bằng số còn phải trả.
 * Phần phiên và bàn do SessionClosingService.closeWrittenOff làm trong cùng giao dịch (#106).
 * Nhom-eh-phan-tich-thiet-ke.md mục 7.4.
 */
@Injectable()
export class WriteOffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoiceRepository,
    private readonly payments: PaymentRepository,
    private readonly invoiceService: InvoiceService,
    private readonly closing: SessionClosingService,
    private readonly credentials: CredentialsService,
    private readonly audit: AuditService,
    private readonly currentShift: CurrentShift,
    @Inject(SESSION_BILLING) private readonly session: SessionBilling,
  ) {}

  async writeOff(user: AuthUser, sessionId: number, input: WriteOffInput, device?: string): Promise<WriteOffResult> {
    // UC-G04, BR-G03: kiểm PIN ngoài giao dịch để lần sai vẫn được lưu; sai PIN 401, bị khóa hoặc chưa nhận ca 403.
    const supervisor = await this.credentials.verifySupervisorPin(
      input.supervisorId,
      input.pin,
      `session:${sessionId}:write_off`,
      device,
    );

    const { qrToken, ...result } = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const snap = await this.session.getForBilling(sessionId, tx); // khóa hàng phiên
      if (snap.status !== 'SERVING' && snap.status !== 'AWAITING_PAYMENT')
        throw conflict('SESSION_NOT_WRITABLE_OFF', 'Phiên đã thanh toán hoặc đã đóng, không đóng thất thu được');
      // BR-E01, BR-E02: số còn phải trả chỉ chốt được khi mọi dòng đã xử lý và đồ trả đã xác nhận.
      await this.invoiceService.requireAllServed(sessionId, tx);
      await this.invoiceService.requireNoPendingReturns(sessionId, tx);

      const unpaid = await this.settleInvoices(user, sessionId, snap, tx, device);
      const priced = await this.invoiceService.price(snap);
      const rows: WriteOffResult['invoices'] = [];
      for (const inv of unpaid) {
        const pays = await this.payments.findByInvoice(inv.id, tx);
        // BR-E11: chuyển khoản còn Chờ xác nhận thì chưa biết khách đã trả hay chưa.
        if (pays.some((p) => p.status === 'PENDING'))
          throw conflict(
            'TRANSFER_PENDING',
            `Hóa đơn ${inv.code} còn chuyển khoản Chờ xác nhận; xác nhận hoặc đánh dấu thất bại trước`,
          );
        const { amountDue } = this.invoiceService.amountDue(inv, snap, priced);
        const paid = await this.payments.sumAllocated(inv.id, tx);
        rows.push({ id: inv.id, code: inv.code, amountDue, paid, writtenOff: Math.max(0, amountDue - paid) });
      }
      const total = rows.reduce((s, r) => s + r.writtenOff, 0);
      // BR-E16: phiên không còn số phải trả thì đóng theo luồng thường, không cần duyệt.
      if (total <= 0)
        throw conflict('NOTHING_TO_WRITE_OFF', 'Phiên không còn số phải trả, đóng phiên theo luồng thường');
      if (total !== input.expectedAmount)
        throw new ConflictException({
          code: 'WRITE_OFF_AMOUNT_CHANGED',
          message: `Số còn phải trả là ${total.toLocaleString('vi-VN')}đ, xem lại rồi duyệt lại`,
          amount: total, // màn hình hiện đúng số này cho quản ca duyệt lại
        });

      for (const r of rows) {
        await this.invoices.setStatus(r.id, 'WRITTEN_OFF', null, tx); // trạng thái cuối, không nhận giao dịch mới
        await this.invoices.bumpVersion(r.id, tx); // màn hình thu ngân đang mở phải tải lại (BR-E12)
      }
      const closed = await this.closing.closeWrittenOff(sessionId, total, tx);
      // BR-G04: người thực hiện và người duyệt ghi riêng; BR-G05: lý do bắt buộc.
      await this.audit.record(
        {
          action: 'SESSION_WRITTEN_OFF',
          actorId: user.id,
          approverId: supervisor.id,
          device,
          target: `session:${sessionId}`,
          reason: input.reason,
          before: { status: snap.status },
          after: {
            status: 'CLOSED',
            writtenOffAmount: total,
            invoices: rows.map(({ id, code, writtenOff }) => ({ id, code, writtenOff })),
            tableIds: closed.tableIds,
          },
        },
        tx,
      );
      return { sessionId, writtenOffAmount: total, invoices: rows, tableIds: closed.tableIds, qrToken: closed.qrToken };
    });
    this.closing.notifyClosed(qrToken);
    return result;
  }

  /**
   * Hóa đơn chưa trả xong của phiên theo dòng món hiện tại: hóa đơn Mở lập theo dòng cũ thì lập lại (BR-E05),
   * dòng chưa thuộc hóa đơn nào (phiên Đang phục vụ chưa lập hóa đơn) vào hóa đơn mới, để phần thất thu có chứng từ.
   */
  private async settleInvoices(
    user: AuthUser,
    sessionId: number,
    snap: BillingSnapshot,
    tx: DbTx,
    device?: string,
  ): Promise<InvoiceWithLines[]> {
    let all = await this.invoices.findBySession(sessionId, tx);
    for (const o of all.filter((i) => i.status === 'OPEN' && i.basedOnLineVersion !== snap.lineVersion)) {
      const fresh = all.find((i) => i.id === o.id)!;
      await this.invoiceService.refresh(user, fresh, snap, tx);
      all = await this.invoices.findBySession(sessionId, tx);
    }
    const priced = await this.invoiceService.price(snap);
    const free = uncoveredLines(priced.billed, snap.lines, coverage(all));
    if (free.length) {
      const inv = await this.invoices.create(
        { code: invoiceCode(sessionId, all.length + 1), sessionId, basedOnLineVersion: snap.lineVersion },
        free,
        tx,
      );
      await this.audit.record(
        {
          action: 'INVOICE_OPENED',
          actorId: user.id,
          device,
          target: `invoice:${inv.id}`,
          after: { code: inv.code, sessionId, lineVersion: snap.lineVersion, lines: inv.lines.map((l) => ({ ...l })), writeOff: true },
        },
        tx,
      );
      all = await this.invoices.findBySession(sessionId, tx);
    }
    return all.filter((i) => i.status === 'OPEN' || i.status === 'PARTIALLY_PAID');
  }
}
