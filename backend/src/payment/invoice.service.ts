import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { ClockService } from '../common/clock.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type {
  InvoiceStatus,
  Payment,
  SessionStatus,
} from '../generated/prisma/client.js';
import {
  BillingCalculator,
  type BilledLine,
  type SaleUnitInfo,
  type TaxLine,
} from './billing-calculator.js';
import {
  billedForInvoice,
  coverage,
  invoiceCode,
  uncoveredLines,
} from './invoice-math.js';
import { InvoiceRepository, type InvoiceWithLines } from './invoice.repository.js';
import { PaymentRepository } from './payment.repository.js';
import {
  type BillingSnapshot,
  PENDING_RETURNS,
  type PendingReturns,
  SALE_UNIT_CATALOG,
  type SaleUnitCatalog,
  SESSION_BILLING,
  type SessionBilling,
} from './ports.js';
import { TaxRateService } from './tax-rate.service.js';

export interface LineView extends BilledLine {
  saleUnitId: number;
  name: string | null;
  unitPrice: number;
}

export interface PaymentView {
  id: number;
  method: Payment['method'];
  status: Payment['status'];
  amount: number;
  allocatedAmount: number;
  excessAmount: number;
  excessStatus: Payment['excessStatus'];
  tenderedAmount: number | null;
  changeAmount: number | null;
  reference: string | null;
  paidAt: Date;
}

export interface InvoiceView {
  id: number;
  code: string;
  sessionId: number;
  status: InvoiceStatus;
  version: number; // gửi lại khi ghi giao dịch (BR-E12)
  basedOnLineVersion: number;
  stale: boolean; // hóa đơn Mở lập theo dòng món cũ (BR-E05): mở lại để tính lại
  issuedAt: Date | null;
  lines: LineView[];
  subtotal: number;
  discountAmount: number;
  amountDue: number;
  paid: number;
  remaining: number;
  payments: PaymentView[];
  taxLines: TaxLine[] | null; // chỉ khi Đã thanh toán, theo issuedAt (BR-H02, BR-H03)
}

export interface SessionInvoices {
  sessionId: number;
  lineVersion: number;
  invoices: InvoiceView[]; // các hóa đơn chưa trả xong; có thể hai hóa đơn khi gọi thêm sau trả một phần (BR-B01)
}

export interface PreBill {
  sessionId: number;
  sessionStatus: SessionStatus;
  lineVersion: number; // phiếu hết hiệu lực khi lineVersion của phiên khác số này (BR-E05, UC-E01 A8)
  at: Date; // thời điểm lập phiếu, giờ máy chủ (BR-G10)
  lines: LineView[];
  subtotal: number;
  discountAmount: number;
  amountDue: number;
  paid: number;
  remaining: number;
  taxLines: TaxLine[]; // tham khảo, theo thuế suất tại thời điểm lập phiếu
}

/** Dòng món đã tính của cả phiên và thông tin đơn vị bán. */
export interface Priced {
  billed: BilledLine[];
  units: Map<number, SaleUnitInfo>;
}

export const conflict = (code: string, message: string) =>
  new ConflictException({ code, message });

export function paymentView(p: Payment): PaymentView {
  return {
    id: p.id,
    method: p.method,
    status: p.status,
    amount: p.amount,
    allocatedAmount: p.allocatedAmount,
    excessAmount: p.excessAmount,
    excessStatus: p.excessStatus,
    tenderedAmount: p.tenderedAmount,
    changeAmount: p.changeAmount,
    reference: p.reference,
    paidAt: p.paidAt,
  };
}

// UC-E02 bước 1–2 (lập hoặc mở hóa đơn) và UC-E01 bước 8–9 (tạm tính). Mục 7.1 nhom-eh-phan-tich-thiet-ke.md.
@Injectable()
export class InvoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoiceRepository,
    private readonly payments: PaymentRepository,
    private readonly calc: BillingCalculator,
    private readonly taxRates: TaxRateService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    @Inject(SESSION_BILLING) private readonly session: SessionBilling,
    @Inject(SALE_UNIT_CATALOG) private readonly catalog: SaleUnitCatalog,
    @Inject(PENDING_RETURNS) private readonly returns: PendingReturns,
  ) {}

  /** Cho module shift (UC-F02, BR-F05): hóa đơn chưa trả và phần chuyển khoản dư Chờ hoàn của các phiên; chỉ đọc. */
  async getUnsettledForSessions(sessionIds: number[], tx?: DbTx) {
    if (!sessionIds.length) return { unpaidInvoices: [], pendingExcess: [] };
    const rows = await this.invoices.findUnsettledBySessions(sessionIds, tx);
    return {
      unpaidInvoices: rows.filter((i) => i.status === 'OPEN' || i.status === 'PARTIALLY_PAID').map(({ id, code, sessionId, status }) => ({ id, code, sessionId, status })),
      pendingExcess: rows.flatMap((i) => i.payments.map((p) => ({ paymentId: p.id, invoiceId: i.id, amount: p.excessAmount }))),
    };
  }

  /** UC-E02 bước 2: lập hoặc mở hóa đơn của phiên Chờ thanh toán. */
  async openForSession(
    user: AuthUser,
    sessionId: number,
    device?: string,
  ): Promise<SessionInvoices> {
    return this.prisma.$transaction(async (tx) => {
      const snap = await this.session.getForBilling(sessionId, tx);
      // BR-E01: chỉ thanh toán phiên Chờ thanh toán.
      if (snap.status !== 'AWAITING_PAYMENT')
        throw conflict(
          'SESSION_NOT_AWAITING_PAYMENT',
          'Phiên chưa ở Chờ thanh toán, yêu cầu thanh toán trước',
        );
      await this.requireAllServed(sessionId, tx);
      await this.requireNoPendingReturns(sessionId, tx);
      const priced = await this.price(snap);
      const all = await this.invoices.findBySession(sessionId, tx);
      const open = all.find((i) => i.status === 'OPEN');

      if (open) {
        // BR-E05: hóa đơn Mở (chưa có giao dịch thành công) lập theo dòng món cũ thì lập lại.
        if (open.basedOnLineVersion !== snap.lineVersion)
          await this.rebuild(user, open, all, snap, priced, tx, device);
      } else {
        // Chưa có hóa đơn Mở: lập từ các dòng chưa thuộc hóa đơn nào. Hóa đơn Trả một phần giữ nguyên
        // dòng món, phần gọi thêm vào hóa đơn mới (BR-B01, BR-E08, #67).
        const free = uncoveredLines(priced.billed, snap.lines, coverage(all));
        if (free.length) {
          const inv = await this.invoices.create(
            {
              code: invoiceCode(sessionId, all.length + 1),
              sessionId,
              basedOnLineVersion: snap.lineVersion,
            },
            free,
            tx,
          );
          await this.audit.record(
            {
              action: 'INVOICE_OPENED',
              actorId: user.id,
              device,
              target: `invoice:${inv.id}`,
              after: {
                code: inv.code,
                sessionId,
                lineVersion: snap.lineVersion,
                lines: inv.lines.map((l) => ({ ...l })),
              },
            },
            tx,
          );
        }
      }

      const unpaid = (await this.invoices.findBySession(sessionId, tx)).filter(
        (i) => i.status !== 'PAID',
      );
      return {
        sessionId,
        lineVersion: snap.lineVersion,
        invoices: await Promise.all(
          unpaid.map((i) => this.buildView(i, snap, priced, tx)),
        ),
      };
    });
  }

  /** GET /invoices/{id}: hóa đơn, số đã thu, còn phải trả. */
  async view(id: number): Promise<InvoiceView> {
    return this.prisma.$transaction(async (tx) => {
      const inv = await this.invoices.findById(id, tx);
      if (!inv) throw new NotFoundException('Không tìm thấy hóa đơn');
      const snap = await this.session.getForBilling(inv.sessionId, tx);
      return this.buildView(inv, snap, await this.price(snap), tx);
    });
  }

  /**
   * UC-E02 A1.3 (thông báo 17): dòng món đổi mà hóa đơn chưa có giao dịch thành công thì lập lại
   * dòng hóa đơn và số phải trả trong cùng giao dịch xác nhận (BR-E05).
   */
  async refresh(
    user: AuthUser,
    invoice: InvoiceWithLines,
    snap: BillingSnapshot,
    tx: DbTx,
  ): Promise<InvoiceWithLines> {
    const all = await this.invoices.findBySession(invoice.sessionId, tx);
    return this.rebuild(user, invoice, all, snap, await this.price(snap), tx);
  }

  /** UC-E01 bước 8–9, A9: tạm tính, không ghi gì (BR-E05). */
  async prebill(sessionId: number): Promise<PreBill> {
    return this.prisma.$transaction(async (tx) => {
      const snap = await this.session.getForBilling(sessionId, tx);
      if (snap.status !== 'SERVING' && snap.status !== 'AWAITING_PAYMENT')
        throw conflict(
          'SESSION_NOT_BILLABLE',
          'Phiên đã thanh toán hoặc đã đóng, không lập tạm tính',
        );
      await this.requireAllServed(sessionId, tx);
      await this.requireNoPendingReturns(sessionId, tx);
      const priced = await this.price(snap);
      const all = await this.invoices.findBySession(sessionId, tx);
      const unpaid = all.filter((i) => i.status !== 'PAID');
      // Tạm tính gồm mọi dòng chưa thuộc hóa đơn đã thanh toán (BR-E15); giảm giá và số đã thu
      // lấy từ các hóa đơn chưa trả xong của phiên.
      const lines = uncoveredLines(
        priced.billed,
        snap.lines,
        coverage(all.filter((i) => i.status === 'PAID')),
      );
      const subtotal = this.calc.subtotal(lines);
      const discount = Math.min(
        subtotal,
        unpaid.reduce((s, i) => s + i.discountAmount, 0),
      );
      let paid = 0;
      for (const i of unpaid) paid += await this.payments.sumAllocated(i.id, tx);
      const at = this.clock.now();
      const amountDue = this.calc.amountDue(lines, discount);
      const rates = await this.taxRates.effectiveRates(
        groupsOf(lines),
        at,
        tx,
      );
      return {
        sessionId,
        sessionStatus: snap.status,
        lineVersion: snap.lineVersion,
        at,
        lines: this.lineViews(lines, snap, priced),
        subtotal,
        discountAmount: discount,
        amountDue,
        paid,
        remaining: Math.max(0, amountDue - paid),
        taxLines: this.calc.taxByGroup(lines, discount, rates),
      };
    });
  }

  /** Dòng món đã tính của cả phiên (BR-E03, BR-E04). */
  async price(snap: BillingSnapshot): Promise<Priced> {
    const ids = [...new Set(snap.lines.map((l) => l.saleUnitId))];
    const units = ids.length ? await this.catalog.getSaleUnits(ids) : [];
    return {
      billed: this.calc.billLines(snap.lines, units),
      units: new Map(units.map((u) => [u.id, u])),
    };
  }

  /** Dòng và số phải trả của một hóa đơn (BR-E06). */
  amountDue(
    invoice: InvoiceWithLines,
    snap: BillingSnapshot,
    priced: Priced,
  ): { billed: BilledLine[]; amountDue: number } {
    const billed = billedForInvoice(invoice.lines, priced.billed, snap.lines);
    return { billed, amountDue: this.calc.amountDue(billed, invoice.discountAmount) };
  }

  async buildView(
    inv: InvoiceWithLines,
    snap: BillingSnapshot,
    priced: Priced,
    tx: DbTx,
  ): Promise<InvoiceView> {
    const { billed, amountDue } = this.amountDue(inv, snap, priced);
    const payments = await this.payments.findByInvoice(inv.id, tx);
    const paid = payments
      .filter((p) => p.status === 'SUCCEEDED')
      .reduce((s, p) => s + p.allocatedAmount, 0);
    const taxLines =
      inv.status === 'PAID' && inv.issuedAt
        ? this.calc.taxByGroup(
            billed,
            inv.discountAmount,
            await this.taxRates.effectiveRates(groupsOf(billed), inv.issuedAt, tx),
          )
        : null;
    return {
      id: inv.id,
      code: inv.code,
      sessionId: inv.sessionId,
      status: inv.status,
      version: inv.version,
      basedOnLineVersion: inv.basedOnLineVersion,
      stale: inv.status === 'OPEN' && inv.basedOnLineVersion !== snap.lineVersion,
      issuedAt: inv.issuedAt,
      lines: this.lineViews(billed, snap, priced),
      subtotal: this.calc.subtotal(billed),
      discountAmount: inv.discountAmount,
      amountDue,
      paid,
      remaining: Math.max(0, amountDue - paid),
      payments: payments.map(paymentView),
      taxLines,
    };
  }

  /** BR-E01, UC-E01 A1: còn món chưa phục vụ thì chưa lập tạm tính, hóa đơn. */
  private async requireAllServed(sessionId: number, tx: DbTx): Promise<void> {
    const lines = await this.session.getUnservedLines(sessionId, tx);
    if (lines.length)
      throw conflict(
        'UNSERVED_LINES',
        `Còn món chưa phục vụ: ${lines.map((l) => `${l.qty} × ${l.item}`).join(', ')}`,
      );
  }

  /** UC-E01 A5, BR-E02: còn yêu cầu trả đồ chờ quầy bia xác nhận thì chưa lập tạm tính, hóa đơn (số trả chưa chốt). */
  private async requireNoPendingReturns(sessionId: number, tx: DbTx): Promise<void> {
    if (await this.returns.hasPending(sessionId, tx))
      throw conflict(
        'RETURN_PENDING',
        'Chờ quầy bia xác nhận đồ trả; rút yêu cầu trả nếu khách giữ lại đồ',
      );
  }

  private async rebuild(
    user: AuthUser,
    open: InvoiceWithLines,
    all: InvoiceWithLines[],
    snap: BillingSnapshot,
    priced: Priced,
    tx: DbTx,
    device?: string,
  ): Promise<InvoiceWithLines> {
    // Chỉ trừ phần đã thuộc hóa đơn khác; dòng của chính hóa đơn này lập lại theo số mới.
    const others = all.filter((i) => i.id !== open.id);
    const free = uncoveredLines(priced.billed, snap.lines, coverage(others));
    const saved = await this.invoices.saveLines(open.id, free, snap.lineVersion, tx);
    await this.audit.record(
      {
        action: 'INVOICE_RECALCULATED',
        actorId: user.id,
        device,
        target: `invoice:${open.id}`,
        before: {
          lineVersion: open.basedOnLineVersion,
          lines: open.lines.map((l) => ({ ...l })),
        },
        after: {
          lineVersion: snap.lineVersion,
          lines: saved.lines.map((l) => ({ ...l })),
        },
      },
      tx,
    );
    return saved;
  }

  private lineViews(
    billed: BilledLine[],
    snap: BillingSnapshot,
    priced: Priced,
  ): LineView[] {
    const src = new Map(snap.lines.map((l) => [l.orderLineId, l]));
    return billed.map((b) => {
      const l = src.get(b.orderLineId)!;
      return {
        ...b,
        saleUnitId: l.saleUnitId,
        name: priced.units.get(l.saleUnitId)?.name ?? null,
        unitPrice: l.unitPrice,
      };
    });
  }
}

export const groupsOf = (billed: BilledLine[]) => [
  ...new Set(billed.map((b) => b.taxGroupId)),
];
