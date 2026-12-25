import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type {
  InvoiceStatus,
  Payment,
  SessionStatus,
  SplitMode,
} from '../generated/prisma/client.js';
import {
  BillingCalculator,
  type BilledLine,
  type EffectiveRate,
  type SaleUnitInfo,
  type TaxLine,
} from './billing-calculator.js';
import {
  billedForInvoice,
  byAmountSplit,
  coverage,
  equalSplit,
  frozenBilled,
  invoiceCode,
  type InvoiceLineQty,
  nextInvoiceSeq,
  SplitError,
  splitByItem,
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
  requestKey: string; // máy vừa gửi mà mất phản hồi nhận ra khoản của mình (BR-E12)
  paidAt: Date;
}

export interface InvoiceView {
  id: number;
  code: string;
  sessionId: number;
  status: InvoiceStatus;
  splitMode: SplitMode; // UC-E03
  splitPool?: LineView[]; // BR-E07: dòng chung, gửi một lần trên hóa đơn chia đầu tiên
  splitLocked?: boolean;
  version: number; // gửi lại khi ghi giao dịch (BR-E12)
  basedOnLineVersion: number;
  stale: boolean; // hóa đơn Mở lập theo dòng món cũ (BR-E05): mở lại để tính lại
  issuedAt: Date | null;
  lines: LineView[];
  subtotal: number;
  discountAmount: number;
  discountReason: string | null; // UC-E04, BR-E13
  amountDue: number;
  paid: number;
  remaining: number;
  payments: PaymentView[];
  taxLines: TaxLine[] | null; // chỉ khi Đã thanh toán, theo issuedAt (BR-H02, BR-H03)
}

export interface SessionInvoices {
  settledTotal: number; // BR-E09: phần phân bổ của các hóa đơn đã trả đủ, không nằm trong invoices.
  sessionId: number;
  lineVersion: number;
  invoices: InvoiceView[]; // các hóa đơn chưa trả xong; có thể hai hóa đơn khi gọi thêm sau trả một phần (BR-B01)
}

/** UC-E03: client gửi các hóa đơn Mở đang xem kèm phiên bản (BR-E12). */
export interface InvoiceRef {
  id: number;
  version: number;
}

export interface SplitInput {
  mode?: 'BY_ITEM' | 'EQUAL' | 'BY_AMOUNT'; // bỏ trống = tách theo món (kiểu cũ)
  invoices: InvoiceRef[];
  parts?: InvoiceLineQty[][]; // BY_ITEM: phần gán cho từng hóa đơn; phần chưa gán vào hóa đơn đầu
  count?: number; // EQUAL: số hóa đơn chia đều
  amounts?: number[]; // BY_AMOUNT: số tiền của n−1 hóa đơn đầu, hóa đơn cuối nhận phần còn lại
}

/** Phần tách được của phiên (UC-E03 tiền điều kiện, A3). */
interface Splittable {
  sessionId: number;
  snap: BillingSnapshot;
  priced: Priced;
  all: InvoiceWithLines[];
  open: InvoiceWithLines[];
  withPayments: Set<number>; // hóa đơn Mở chỉ có giao dịch thất bại: không xóa được
  pool: BilledLine[];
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

/**
 * Hóa đơn chia đều / theo số tiền (UC-E03 A1, A2): số phải trả chốt ở assignedAmount, dòng món chỉ giữ để
 * phân bổ thuế theo tỷ lệ nhóm (BR-H06) và khóa dòng đã thu (BR-E08).
 */
export const isShare = (inv: { splitMode: SplitMode }): boolean =>
  inv.splitMode === 'EQUAL' || inv.splitMode === 'BY_AMOUNT';

const collectedShare = (i: InvoiceWithLines) =>
  isShare(i) && (i.status === 'PAID' || i.status === 'PARTIALLY_PAID');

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
    requestKey: p.requestKey,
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
    private readonly currentShift: CurrentShift,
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
      await this.currentShift.require(user.id, tx); // BR-F01
      const snap = await this.session.getForBilling(sessionId, tx);
      // BR-E01: chỉ thanh toán phiên Chờ thanh toán.
      if (snap.status !== 'AWAITING_PAYMENT')
        throw conflict(
          'SESSION_NOT_AWAITING_PAYMENT',
          'Phiên chưa ở Chờ thanh toán, yêu cầu thanh toán trước',
        );
      await this.requireAllServed(sessionId, tx);
      await this.requireNoPendingReturns(sessionId, tx);
      await this.requireItemsChecked(sessionId, tx);
      const priced = await this.price(snap);
      const all = await this.invoices.findBySession(sessionId, tx);
      const opens = all.filter((i) => i.status === 'OPEN');

      if (opens.length) {
        // BR-E05: hóa đơn Mở (chưa có giao dịch thành công) lập theo dòng món cũ thì lập lại. Hóa đơn tách theo món
        // lập lại lần lượt theo id: hóa đơn đầu nhận phần mới chưa gán (BR-E07), hóa đơn sau giữ phần của mình.
        const share = opens.find((i) => isShare(i) && i.basedOnLineVersion !== snap.lineVersion);
        if (share) await this.checkShare(share, all, snap, priced, tx);
        for (const o of opens) {
          if (o.basedOnLineVersion === snap.lineVersion) continue;
          if (isShare(o)) {
            // Chia đều / theo số tiền: số tiền từng hóa đơn đã chốt nên chỉ dời mốc dòng món (BR-E07).
            await this.invoices.setBasedOnLineVersion(o.id, snap.lineVersion, tx);
            continue;
          }
          const fresh = await this.invoices.findBySession(sessionId, tx);
          await this.rebuild(user, fresh.find((i) => i.id === o.id)!, fresh, snap, priced, tx, device);
        }
        if (opens.length > 1) await this.dropEmptySplits(user, sessionId, tx, device);
      }
      // Dòng chưa thuộc hóa đơn nào: hóa đơn Trả một phần giữ nguyên dòng món, phần gọi thêm vào hóa đơn mới
      // (BR-B01, BR-E08, #67). Sau khi chia đều / theo số tiền, món gọi thêm cũng vào hóa đơn mới vì số đã chốt.
      const current = await this.invoices.findBySession(sessionId, tx);
      const free = uncoveredLines(priced.billed, snap.lines, coverage(current));
      if (free.length) {
        const inv = await this.invoices.create(
          {
            code: invoiceCode(sessionId, nextInvoiceSeq(current)),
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

      const view = await this.sessionInvoices(sessionId, snap, priced, tx);
      // BR-E14: khách đã trả đủ rồi gọi thêm, phần gọi thêm hủy hoặc miễn hết thì không còn gì để thu,
      // không có giao dịch nào đưa phiên về Đã thanh toán nên chuyển ở đây.
      if (
        current.some((i) => i.status === 'PAID') &&
        view.invoices.every((i) => !i.lines.length && i.remaining === 0)
      )
        await this.session.markPaid(sessionId, tx);
      return view;
    });
  }

  /**
   * UC-E03 luồng chính: tách theo món, chia đều hay theo số tiền (BR-E07). Hóa đơn tách thanh toán riêng
   * (UC-E02); hóa đơn theo món tự tính thuế theo dòng nó chứa, hai kiểu còn lại theo tỷ lệ nhóm thuế của
   * phần tách (BR-H06).
   */
  async split(
    user: AuthUser,
    sessionId: number,
    input: SplitInput,
    device?: string,
  ): Promise<SessionInvoices> {
    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const ctx = await this.splittable(sessionId, input.invoices, tx);
      const total = this.calc.subtotal(ctx.pool);
      let parts: BilledLine[][];
      let mode: SplitMode;
      let assigned: number[] | undefined;
      try {
        if (!input.mode || input.mode === 'BY_ITEM') {
          parts = splitByItem(ctx.pool, ctx.snap.lines, input.parts ?? []);
          mode = 'BY_ITEM';
        } else {
          assigned =
            input.mode === 'EQUAL'
              ? equalSplit(total, input.count ?? 0)
              : byAmountSplit(total, input.amounts ?? []);
          // Mỗi hóa đơn giữ dòng của cả phần tách: dùng cho tỷ lệ nhóm thuế (BR-H06) và khóa dòng đã thu (BR-E08).
          parts = assigned.map(() => ctx.pool);
          mode = input.mode;
        }
      } catch (e) {
        if (e instanceof SplitError)
          throw new BadRequestException({ code: e.code, message: e.message });
        throw e;
      }
      await this.saveSplit(user, ctx, parts, mode, 'INVOICE_SPLIT', tx, device, assigned);
      return this.sessionInvoices(sessionId, ctx.snap, ctx.priced, tx);
    });
  }

  /** UC-E03 A4: gộp các hóa đơn tách (đều còn Mở, chưa có giao dịch thành công hay chờ xác nhận) về một hóa đơn. */
  async mergeSplit(
    user: AuthUser,
    sessionId: number,
    invoices: InvoiceRef[],
    device?: string,
  ): Promise<SessionInvoices> {
    return this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const ctx = await this.splittable(sessionId, invoices, tx);
      if (ctx.open.length < 2)
        throw ctx.all.length > ctx.open.length
          ? conflict(
              'INVOICE_HAS_PAYMENT',
              'Các hóa đơn tách khác đã thu tiền, không gộp được; thu tiếp hóa đơn còn lại (A3)',
            )
          : conflict('NOT_SPLIT', 'Hóa đơn chưa tách, không có gì để gộp');
      await this.saveSplit(user, ctx, [ctx.pool], 'NONE', 'INVOICE_MERGED', tx, device);
      return this.sessionInvoices(sessionId, ctx.snap, ctx.priced, tx);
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
   * onlyChecked: món gọi thêm chưa kiểm đồ với khách thì để ngoài, vào hóa đơn sau khi kiểm (BR-E02).
   */
  async refresh(
    user: AuthUser,
    invoice: InvoiceWithLines,
    snap: BillingSnapshot,
    tx: DbTx,
    onlyChecked = false,
  ): Promise<InvoiceWithLines> {
    const all = await this.invoices.findBySession(invoice.sessionId, tx);
    const priced = await this.price(snap);
    if (isShare(invoice)) {
      await this.checkShare(invoice, all, snap, priced, tx);
      return this.invoices.setBasedOnLineVersion(invoice.id, snap.lineVersion, tx);
    }
    if (onlyChecked && (await this.returns.needsCheck(invoice.sessionId, tx))) {
      const own = new Set(invoice.lines.map((l) => l.orderLineId));
      const billed = priced.billed.filter((b) => own.has(b.orderLineId));
      return this.rebuild(user, invoice, all, snap, { ...priced, billed }, tx);
    }
    return this.rebuild(user, invoice, all, snap, priced, tx);
  }

  // BR-E07: chỉ đối chiếu các dòng đã chia để món gọi thêm không che khoản miễn/hủy.
  private async checkShare(
    share: InvoiceWithLines, all: InvoiceWithLines[], snap: BillingSnapshot, priced: Priced, tx: DbTx,
  ) {
    const assigned = all.filter(isShare).reduce((sum, i) => sum + (i.assignedAmount ?? 0), 0);
    const ids = new Set(share.lines.map((l) => l.orderLineId));
    const others = all.filter((i) => !isShare(i));
    const billed = uncoveredLines(priced.billed, snap.lines, coverage(others)).filter((b) => ids.has(b.orderLineId));
    if (this.calc.subtotal(billed) < assigned)
      throw new ConflictException({
        code: 'SPLIT_TOTAL_DECREASED',
        message: 'Tổng tiền món đã chia giảm, vui lòng tách lại hóa đơn trước khi thu.',
        ...await this.sessionInvoices(share.sessionId, snap, priced, tx),
      });
  }

  /** UC-E01 bước 8–9, A9: tạm tính, không ghi gì (BR-E05). guestsGone: khách bỏ về nên không kiểm đồ được (BR-E16). */
  prebill(sessionId: number, guestsGone = false): Promise<PreBill> {
    return this.prisma.$transaction((tx) => this.prebillIn(sessionId, tx, guestsGone));
  }

  async prebillIn(sessionId: number, tx: DbTx, guestsGone = false): Promise<PreBill> {
    const snap = await this.session.getForBilling(sessionId, tx);
    if (snap.status !== 'SERVING' && snap.status !== 'AWAITING_PAYMENT')
      throw conflict(
        'SESSION_NOT_BILLABLE',
        'Phiên đã thanh toán hoặc đã đóng, không lập tạm tính',
      );
    await this.requireAllServed(sessionId, tx);
    await this.requireNoPendingReturns(sessionId, tx);
    if (!guestsGone) await this.requireItemsChecked(sessionId, tx);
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
    const lineSubtotal = this.calc.subtotal(lines);
    // Hóa đơn chia đều / theo số tiền chứa dòng của cả phần tách, nên khi một phần đã trả thì phần còn lại
    // không nằm trong `lines`; cộng lại theo số đã chốt của từng hóa đơn (BR-E07).
    const paidShare = all.some((i) => i.status === 'PAID' && isShare(i));
    const shareGross = paidShare
      ? unpaid.filter(isShare).reduce((s, i) => s + (i.assignedAmount ?? 0), 0)
      : 0;
    const subtotal = lineSubtotal + shareGross;
    const discount = Math.min(
      subtotal,
      unpaid.reduce((s, i) => s + i.discountAmount, 0),
    );
    let paid = 0;
    for (const i of unpaid) paid += await this.payments.sumAllocated(i.id, tx);
    const at = this.clock.now();
    const amountDue = Math.max(0, subtotal - discount);
    const rates = await this.taxRates.effectiveRates(groupsOf(lines), at, tx);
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
      // shortcut: khi đã có hóa đơn chia đều / theo số tiền được trả, thuế tạm tính chỉ còn trên dòng chưa thuộc
      // hóa đơn đã trả (thuế từng hóa đơn chốt lúc thanh toán, BR-H02); nâng cấp khi cần tạm tính đủ thuế cả phần tách.
      taxLines: this.calc.taxByGroup(
        lines,
        Math.min(discount, lineSubtotal),
        rates,
      ),
    };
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

  /** Dòng và số phải trả của một hóa đơn (BR-E06). Chia đều / theo số tiền: số phải trả là số đã chốt. */
  amountDue(
    invoice: InvoiceWithLines,
    snap: BillingSnapshot,
    priced: Priced,
  ): { billed: BilledLine[]; amountDue: number } {
    // BR-E15, BR-G09: hóa đơn Đã thanh toán dùng dòng đã chốt, sửa danh mục sau đó không làm đổi (#120).
    const frozen = invoice.status === 'PAID' ? frozenBilled(invoice.lines) : null;
    let billed = frozen ?? billedForInvoice(invoice.lines, priced.billed, snap.lines);
    // Hóa đơn trả trước khi có cột chốt thành tiền: nhóm thuế đã ghi trên dòng vẫn thắng danh mục hiện tại (BR-H13).
    if (invoice.status === 'PAID' && !frozen) {
      const group = new Map(invoice.lines.map((l) => [l.orderLineId, l.taxGroupId]));
      billed = billed.map((b) => ({ ...b, taxGroupId: group.get(b.orderLineId) ?? b.taxGroupId }));
    }
    if (isShare(invoice))
      return {
        billed,
        amountDue: Math.max(
          0,
          (invoice.assignedAmount ?? 0) - invoice.discountAmount,
        ),
      };
    return { billed, amountDue: this.calc.amountDue(billed, invoice.discountAmount) };
  }

  /** Thuế một hóa đơn: theo món tính theo dòng, chia đều / theo số tiền phân bổ theo tỷ lệ nhóm (BR-H06). */
  taxFor(
    invoice: InvoiceWithLines,
    billed: BilledLine[],
    rates: EffectiveRate[],
  ): TaxLine[] {
    if (!isShare(invoice))
      return this.calc.taxByGroup(billed, invoice.discountAmount, rates);
    return this.calc.taxByAssigned(
      billed,
      invoice.assignedAmount ?? 0,
      invoice.discountAmount,
      rates,
    );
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
        ? this.taxFor(
            inv,
            billed,
            await this.taxRates.effectiveRates(groupsOf(billed), inv.issuedAt, tx),
          )
        : null;
    const share = isShare(inv);
    return {
      id: inv.id,
      code: inv.code,
      sessionId: inv.sessionId,
      status: inv.status,
      splitMode: inv.splitMode,
      version: inv.version,
      basedOnLineVersion: inv.basedOnLineVersion,
      stale: inv.status === 'OPEN' && inv.basedOnLineVersion !== snap.lineVersion,
      issuedAt: inv.issuedAt,
      // Chia đều / theo số tiền: dòng món của cả phần tách không hiển thị lại trên từng hóa đơn; số phải trả
      // đã chốt nên hiện ở subtotal (BR-E07).
      lines: share ? [] : this.lineViews(billed, snap, priced, inv.status === 'PAID' ? inv.lines : []),
      subtotal: share ? (inv.assignedAmount ?? 0) : this.calc.subtotal(billed),
      discountAmount: inv.discountAmount,
      discountReason: inv.discountReason,
      amountDue,
      paid,
      remaining: Math.max(0, amountDue - paid),
      payments: payments.map(paymentView),
      taxLines,
    };
  }

  /** Các hóa đơn chưa trả xong của phiên (UC-E02 bước 2). */
  private async sessionInvoices(
    sessionId: number,
    snap: BillingSnapshot,
    priced: Priced,
    tx: DbTx,
  ): Promise<SessionInvoices> {
    const all = await this.invoices.findBySession(sessionId, tx);
    const invoices = await Promise.all(
      all.filter((i) => i.status !== 'PAID').map((i) => this.buildView(i, snap, priced, tx)),
    );
    const share = invoices.find(isShare);
    if (all.some(collectedShare)) {
      for (const i of invoices) i.splitLocked = true;
    } else if (share) {
      // BR-E07: tính dòng chung một lần, các hóa đơn theo món đã có lines riêng.
      const pool = uncoveredLines(priced.billed, snap.lines, coverage(all.filter((i) => !isShare(i))));
      share.splitPool = this.lineViews(pool, snap, priced);
    }
    const settled = await Promise.all(
      all.filter((i) => i.status === 'PAID').map((i) => this.payments.sumAllocated(i.id, tx)),
    );
    return { sessionId, lineVersion: snap.lineVersion, invoices, settledTotal: settled.reduce((sum, amount) => sum + amount, 0) };
  }

  /**
   * UC-E03 tiền điều kiện, A3: phiên Chờ thanh toán, phần tách là các hóa đơn Mở không có giao dịch thành công hay
   * chờ xác nhận, cộng dòng mới chưa thuộc hóa đơn nào. Client phải đang xem đúng các hóa đơn đó (BR-E12).
   */
  private async splittable(
    sessionId: number,
    seen: InvoiceRef[],
    tx: DbTx,
  ): Promise<Splittable> {
    const snap = await this.session.getForBilling(sessionId, tx); // khóa hàng phiên
    if (snap.status !== 'AWAITING_PAYMENT')
      throw conflict(
        'SESSION_NOT_AWAITING_PAYMENT',
        'Phiên chưa ở Chờ thanh toán, yêu cầu thanh toán trước',
      );
    await this.requireAllServed(sessionId, tx);
    await this.requireNoPendingReturns(sessionId, tx);
    await this.requireItemsChecked(sessionId, tx);
    const priced = await this.price(snap);
    const all = await this.invoices.findBySession(sessionId, tx);
    // BR-E07, BR-E08: mỗi phần đã thu bao phủ toàn bộ dòng của nhóm chia.
    if (all.some(collectedShare))
      throw conflict('INVOICE_HAS_PAYMENT', 'Đã thu tiền trên hóa đơn chia, không thể tách hoặc gộp lại');
    const open = all.filter((i) => i.status === 'OPEN');
    if (!open.length)
      throw conflict(
        'NOTHING_TO_SPLIT',
        'Không có hóa đơn Mở để tách; hóa đơn đã thu một phần không tách lại được (A3)',
      );
    const withPayments = new Set<number>();
    for (const inv of open) {
      const ps = await this.payments.findByInvoice(inv.id, tx);
      if (ps.some((p) => p.status !== 'FAILED'))
        throw conflict(
          'INVOICE_HAS_PAYMENT',
          `Hóa đơn ${inv.code} có giao dịch chờ xác nhận hoặc đã thu, không tách hay gộp được (A3)`,
        );
      if (ps.length) withPayments.add(inv.id);
      if (inv.discountAmount > 0)
        throw conflict(
          'INVOICE_HAS_DISCOUNT',
          `Hóa đơn ${inv.code} có giảm giá; bỏ giảm giá rồi tách, sau đó giảm giá trên từng hóa đơn`,
        );
    }
    // A3: client gửi kèm hóa đơn đã thu (một phần hoặc đủ) thì báo rõ lý do, không lẫn với BR-E12.
    const billed = all.find((i) => i.status !== 'OPEN' && seen.some((s) => s.id === i.id));
    if (billed)
      throw conflict(
        'INVOICE_HAS_PAYMENT',
        `Hóa đơn ${billed.code} đã thu tiền, không tách hay gộp được; chỉ tách, gộp các hóa đơn còn Mở (A3)`,
      );
    const versions = new Map(seen.map((i) => [i.id, i.version]));
    const changed = () =>
      conflict('INVOICE_CHANGED', 'Hóa đơn vừa được cập nhật, tải lại rồi thao tác lại');
    if (versions.size !== open.length || open.some((i) => versions.get(i.id) !== i.version))
      throw changed();
    for (const inv of open)
      if (!(await this.invoices.claimVersion(inv.id, inv.version, tx))) throw changed();
    // Dòng của hóa đơn Mở và dòng mới gọi thêm, theo số tính tiền hiện tại (BR-E05).
    const pool = uncoveredLines(
      priced.billed,
      snap.lines,
      coverage(all.filter((i) => i.status !== 'OPEN')),
    );
    return { sessionId, snap, priced, all, open, withPayments, pool };
  }

  /**
   * Lưu kết quả tách/gộp: dùng lại hóa đơn Mở có sẵn theo id (ưu tiên hóa đơn có giao dịch thất bại vì không xóa
   * được), lập thêm hóa đơn mới, xóa hóa đơn thừa. Nhật ký trước/sau (BR-G05).
   */
  private async saveSplit(
    user: AuthUser,
    ctx: Splittable,
    parts: BilledLine[][],
    mode: SplitMode,
    action: 'INVOICE_SPLIT' | 'INVOICE_MERGED',
    tx: DbTx,
    device?: string,
    assigned?: number[], // UC-E03 A1, A2: số phải trả của từng hóa đơn chia đều / theo số tiền
  ): Promise<void> {
    const { sessionId, snap, open, withPayments } = ctx;
    const ranked = [...open].sort(
      (a, b) =>
        Number(withPayments.has(b.id)) - Number(withPayments.has(a.id)) || a.id - b.id,
    );
    const keep = ranked.slice(0, parts.length).sort((a, b) => a.id - b.id);
    const drop = ranked.slice(parts.length);
    if (drop.some((i) => withPayments.has(i.id)))
      throw conflict(
        'INVOICE_HAS_PAYMENT',
        'Hóa đơn tách đã có giao dịch (kể cả thất bại) không xóa được; giữ ít nhất số hóa đơn đó',
      );
    for (const inv of drop) await this.invoices.remove(inv.id, tx);
    let seq = nextInvoiceSeq(ctx.all);
    const saved: InvoiceWithLines[] = [];
    for (const [k, lines] of parts.entries())
      saved.push(
        k < keep.length
          ? await this.invoices.saveLines(
              keep[k].id,
              lines,
              snap.lineVersion,
              tx,
              mode,
              assigned?.[k] ?? null,
            )
          : await this.invoices.create(
              {
                code: invoiceCode(sessionId, seq++),
                sessionId,
                basedOnLineVersion: snap.lineVersion,
                splitMode: mode,
                assignedAmount: assigned?.[k] ?? null,
              },
              lines,
              tx,
            ),
      );
    const brief = (i: InvoiceWithLines) => ({
      id: i.id,
      code: i.code,
      assignedAmount: i.assignedAmount,
      lines: i.lines.map((l) => ({ ...l })),
    });
    await this.audit.record(
      {
        action,
        actorId: user.id,
        device,
        target: `session:${sessionId}`,
        before: { invoices: open.map(brief) },
        after: { splitMode: mode, lineVersion: snap.lineVersion, invoices: saved.map(brief) },
      },
      tx,
    );
  }

  /** Sau khi lập lại hóa đơn đã tách, hóa đơn tách không còn món (món bị hủy, trả) và chưa có giao dịch thì xóa. */
  private async dropEmptySplits(
    user: AuthUser,
    sessionId: number,
    tx: DbTx,
    device?: string,
  ): Promise<void> {
    const opens = (await this.invoices.findBySession(sessionId, tx)).filter(
      (i) => i.status === 'OPEN',
    );
    // Hóa đơn trống không thu được (NOTHING_DUE) nên giữ lại thì phiên không bao giờ sang Đã thanh toán (BR-E14).
    // Chỉ giữ một hóa đơn trống khi mọi hóa đơn đều trống.
    let left = opens.length;
    for (const inv of opens.reverse()) {
      if (inv.lines.length || left === 1) continue;
      if ((await this.payments.findByInvoice(inv.id, tx)).length) continue;
      await this.invoices.remove(inv.id, tx);
      left--;
      await this.audit.record(
        {
          action: 'INVOICE_MERGED',
          actorId: user.id,
          device,
          target: `invoice:${inv.id}`,
          before: { code: inv.code, lines: [] },
          after: { removed: true, reason: 'Hóa đơn tách không còn món sau khi lập lại (BR-E05)' },
        },
        tx,
      );
    }
  }

  /** BR-E01, UC-E01 A1: còn món chưa phục vụ thì chưa lập tạm tính, hóa đơn. */
  async requireAllServed(sessionId: number, tx: DbTx): Promise<void> {
    const lines = await this.session.getUnservedLines(sessionId, tx);
    if (lines.length)
      throw conflict(
        'UNSERVED_LINES',
        `Còn món chưa phục vụ: ${lines.map((l) => `${l.qty} × ${l.item}`).join(', ')}`,
      );
  }

  /** UC-E01 A5, BR-E02: còn yêu cầu trả đồ chờ quầy bia xác nhận thì chưa lập tạm tính, hóa đơn (số trả chưa chốt). */
  async requireNoPendingReturns(sessionId: number, tx: DbTx): Promise<void> {
    if (await this.returns.hasPending(sessionId, tx))
      throw conflict(
        'RETURN_PENDING',
        'Chờ quầy bia xác nhận đồ trả; rút yêu cầu trả nếu khách giữ lại đồ',
      );
  }

  /** BR-E02: bàn nào cũng kiểm món với khách trước khi lập tạm tính, hóa đơn. Khách bỏ về (thất thu) không qua bước này. */
  private async requireItemsChecked(sessionId: number, tx: DbTx): Promise<void> {
    if (await this.returns.needsCheck(sessionId, tx))
      throw conflict('ITEMS_NOT_CHECKED', 'Chưa kiểm đồ với khách, kiểm xong mới lập tạm tính');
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

  /**
   * BR-E15, BR-G09: chốt dòng khi hóa đơn sang Đã thanh toán (gọi trong cùng giao dịch, trước setStatus PAID):
   * thành tiền đã trừ giá hoàn vỏ, nhóm thuế, tên đơn vị bán lấy theo danh mục lúc thu (#120).
   */
  async freezeLines(inv: InvoiceWithLines, snap: BillingSnapshot, priced: Priced, tx: DbTx): Promise<void> {
    const { billed } = this.amountDue({ ...inv, status: 'OPEN' }, snap, priced);
    const views = this.lineViews(billed, snap, priced, []);
    await this.invoices.freezeLines(
      inv.id,
      views.map((v) => ({ orderLineId: v.orderLineId, amount: v.amount, taxGroupId: v.taxGroupId, name: v.name })),
      tx,
    );
  }

  private lineViews(
    billed: BilledLine[],
    snap: BillingSnapshot,
    priced: Priced,
    frozen: InvoiceLineQty[] = [],
  ): LineView[] {
    const src = new Map(snap.lines.map((l) => [l.orderLineId, l]));
    const frozenName = new Map(frozen.map((l) => [l.orderLineId, l.name]));
    return billed.map((b) => {
      const l = src.get(b.orderLineId)!;
      return {
        ...b,
        saleUnitId: l.saleUnitId,
        // BR-E15: hóa đơn đã thu giữ tên lúc thu.
        name: frozenName.get(b.orderLineId) ?? priced.units.get(l.saleUnitId)?.name ?? null,
        unitPrice: l.unitPrice,
      };
    });
  }
}

export const groupsOf = (billed: BilledLine[]) => [
  ...new Set(billed.map((b) => b.taxGroupId)),
];
