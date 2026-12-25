import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuditEntry } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import type { CurrentShift } from '../common/current-shift.js';
import type { Payment, Role, SplitMode } from '../generated/prisma/client.js';
import {
  BillingCalculator,
  type BillableLine,
  type BilledLine,
  type SaleUnitInfo,
} from './billing-calculator.js';
import type { InvoiceWithLines } from './invoice.repository.js';
import { InvoiceService } from './invoice.service.js';
import type { NewPayment } from './payment.repository.js';
import { PaymentService, type RecordPaymentInput } from './payment.service.js';
import { CheckoutService } from './checkout.service.js';
import { DiscountService } from './discount.service.js';
import type { BillingSnapshot, RealtimeEvent, UnservedLine } from './ports.js';
import { RevenueReportService } from './revenue-report.service.js';
import { TaxRateService } from './tax-rate.service.js';
import { localDate } from './tax-schedule.js';
import { WriteOffService } from './write-off.service.js';

// UC-E01 (tạm tính), UC-E02 (mục 7 nhom-eh-phan-tich-thiet-ke.md), UC-H01 A4. CSDL và module khác giả lập
// trong bộ nhớ; $transaction hoàn tác mọi thay đổi khi có lỗi như giao dịch CSDL thật.

const FOOD = 1; // 8% đến 31/12/2026, 10% từ 01/01/2027 (dữ liệu mẫu UC-H01)
const BEER = 2; // 10%
const SESSION = 5;
const cashier: AuthUser = { id: 3, username: 'thungan01', fullName: 'Thu ngân', role: 'THU_NGAN' };

const units: SaleUnitInfo[] = [
  { id: 10, name: 'Lẩu (nồi)', taxGroupId: FOOD, bottlesPerUnit: null, refundPerBottle: null },
  { id: 20, name: 'Bia chai', taxGroupId: BEER, bottlesPerUnit: null, refundPerBottle: null },
];

const line = (id: number, saleUnitId: number, unitPrice: number, qtyServed: number, extra: Partial<BillableLine> = {}): BillableLine => ({
  orderLineId: id,
  saleUnitId,
  unitPrice,
  qtyServed,
  qtyReturned: 0,
  qtyWaived: 0,
  bottlesReturned: 0,
  ...extra,
});

// V1: đồ ăn 600.000, bia 400.000 → 1.000.000
const v1Lines = () => [line(1, 10, 300_000, 2), line(2, 20, 20_000, 20)];

function setup() {
  let invoiceSeq = 0;
  let paymentSeq = 0;
  const db = {
    now: new Date(2026, 11, 8, 20, 0),
    session: { status: 'AWAITING_PAYMENT', lineVersion: 1, lines: v1Lines() } as BillingSnapshot,
    invoices: [] as InvoiceWithLines[],
    payments: [] as Payment[],
    audit: [] as AuditEntry[],
    printed: 0,
    markPaid: 0,
    unserved: [] as UnservedLine[],
    pendingReturns: false,
    needsCheck: false,
    shiftOpen: true,
    shiftId: 7, // ca đang mở của người thao tác
    closedShifts: [] as number[], // ca đã gửi chốt (BR-F09)
    units: structuredClone(units), // danh mục hiện tại; test sửa được (BR-G09)
    notified: [] as { role: Role; event: RealtimeEvent }[],
    closedWrittenOff: null as { sessionId: number; amount: number } | null,
    // P05 theo prisma/seed.ts: thu ngân tự áp ≤ 5% và ≤ 50.000đ (BR-E13)
    discountLimit: { maxPercent: 5, maxAmount: 50_000 },
    // P20 theo prisma/seed.ts (tài khoản thử, #102)
    transferAccount: { bankBin: '970436', accountNo: '0123456789', accountName: 'BIA HOI TU LO DEMO', demo: true },
  };
  const clone = <T>(x: T): T => structuredClone(x);

  const prisma = {
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const saved = clone({ s: db.session, i: db.invoices, p: db.payments, a: db.audit, m: db.markPaid, w: db.closedWrittenOff });
      try {
        return await fn({});
      } catch (e) {
        Object.assign(db, { session: saved.s, invoices: saved.i, payments: saved.p, audit: saved.a, markPaid: saved.m, closedWrittenOff: saved.w });
        throw e;
      }
    },
  };
  const inv = (id: number) => db.invoices.find((i) => i.id === id)!;
  const invoiceRepo = {
    findById: async (id: number) => clone(db.invoices.find((i) => i.id === id) ?? null),
    findBySession: async (sid: number) => clone(db.invoices.filter((i) => i.sessionId === sid)),
    async create(
      data: { code: string; sessionId: number; basedOnLineVersion: number; splitMode?: SplitMode; assignedAmount?: number | null },
      billed: BilledLine[],
    ) {
      const row: InvoiceWithLines = {
        id: ++invoiceSeq, splitMode: 'NONE', ...data, status: 'OPEN', assignedAmount: data.assignedAmount ?? null, issuedAt: null,
        discountAmount: 0, discountReason: null, discountApprovedById: null, createdAt: db.now, version: 0,
        lines: billed.map((b) => ({ orderLineId: b.orderLineId, quantity: b.quantity, amount: b.amount })),
      };
      db.invoices.push(row);
      return clone(row);
    },
    async saveLines(
      id: number,
      billed: BilledLine[],
      lineVersion: number,
      _tx?: unknown,
      splitMode?: SplitMode,
      assignedAmount?: number | null,
    ) {
      if (splitMode) {
        inv(id).splitMode = splitMode;
        inv(id).assignedAmount = assignedAmount ?? null;
      }
      Object.assign(inv(id), {
        basedOnLineVersion: lineVersion,
        version: inv(id).version + 1,
        lines: billed.map((b) => ({ orderLineId: b.orderLineId, quantity: b.quantity, amount: b.amount })),
      });
      return clone(inv(id));
    },
    async setBasedOnLineVersion(id: number, lineVersion: number) {
      Object.assign(inv(id), { basedOnLineVersion: lineVersion, version: inv(id).version + 1 });
      return clone(inv(id));
    },
    async setDiscount(id: number, data: { amount: number; reason: string | null; approvedById: number | null }) {
      Object.assign(inv(id), {
        discountAmount: data.amount,
        discountReason: data.reason,
        discountApprovedById: data.approvedById,
        version: inv(id).version + 1,
      });
      return clone(inv(id));
    },
    async claimVersion(id: number, expected: number) {
      const i = inv(id);
      if (i.version !== expected || i.status === 'PAID') return false;
      i.version++;
      return true;
    },
    async remove(id: number) {
      if (db.payments.some((p) => p.invoiceId === id)) throw new Error('FK payment_invoice_id_fkey');
      db.invoices = db.invoices.filter((i) => i.id !== id);
    },
    bumpVersion: async (id: number) => {
      inv(id).version++;
    },
    freezeLines: async (id: number, lines: { orderLineId: number; amount: number; taxGroupId: number; name: string | null }[]) => {
      for (const l of lines) Object.assign(inv(id).lines.find((x) => x.orderLineId === l.orderLineId)!, l);
    },
    setStatus: async (id: number, status: InvoiceWithLines['status'], issuedAt: Date | null) =>
      void Object.assign(inv(id), { status }, issuedAt ? { issuedAt } : {}),
    allPaidForSession: async (sid: number) => db.invoices.every((i) => i.sessionId !== sid || i.status === 'PAID' || !i.lines.length),
    findPaidIssuedBetween: async (start: Date, end: Date) =>
      clone(db.invoices.filter((i) => i.status === 'PAID' && i.issuedAt! >= start && i.issuedAt! < end)),
  };
  const pay = (id: number) => db.payments.find((p) => p.id === id)!;
  const p2002 = () => Object.assign(new Error('Unique constraint'), { code: 'P2002' });
  const paymentRepo = {
    findByRequestKey: async (k: string) => clone(db.payments.find((p) => p.requestKey === k) ?? null),
    findByInvoice: async (id: number) => clone(db.payments.filter((p) => p.invoiceId === id)),
    findById: async (id: number) => clone(db.payments.find((p) => p.id === id) ?? null),
    findByIdForUpdate: async (id: number) => clone(db.payments.find((p) => p.id === id) ?? null),
    sumAllocated: async (id: number) =>
      db.payments.filter((p) => p.invoiceId === id && p.status === 'SUCCEEDED').reduce((s, p) => s + p.allocatedAmount, 0),
    async create(data: NewPayment) {
      if (db.payments.some((p) => p.requestKey === data.requestKey)) throw p2002();
      if (data.reference && db.payments.some((p) => p.reference === data.reference)) throw p2002();
      const row: Payment = {
        id: ++paymentSeq, excessAmount: 0, excessStatus: null, excessRefundRef: null, excessRefundReason: null,
        tenderedAmount: null, changeAmount: null, reference: null, settledShiftId: null, resolvedAt: null, ...data,
      };
      checkPayment(row);
      db.payments.push(row);
      return clone(row);
    },
    async markSucceeded(
      id: number, received: number, alloc: { allocated: number; excess: number }, paidAt: Date, settledShiftId: number | null,
    ) {
      Object.assign(pay(id), {
        status: 'SUCCEEDED', amount: received, allocatedAmount: alloc.allocated, excessAmount: alloc.excess,
        excessStatus: alloc.excess > 0 ? 'AWAITING_REFUND' : null, paidAt, resolvedAt: paidAt, settledShiftId,
      });
      checkPayment(pay(id));
      return clone(pay(id));
    },
    markFailed: async (id: number, resolvedAt: Date) => (Object.assign(pay(id), { status: 'FAILED', resolvedAt }), clone(pay(id))),
    findForShiftLedger: async (sid: number) =>
      clone(
        db.payments
          .filter((p) => p.shiftId === sid || p.settledShiftId === sid)
          .map((p) => ({ ...p, invoice: db.invoices.find((i) => i.id === p.invoiceId)! })),
      ),
    findPendingBefore: async (t: Date) => clone(db.payments.filter((p) => p.status === 'PENDING' && p.paidAt < t)),
  };
  const rates = [
    { id: 1, taxGroupId: FOOD, rate: 8, validFrom: '2025-07-01', validTo: '2026-12-31' as string | null },
    { id: 2, taxGroupId: FOOD, rate: 10, validFrom: '2027-01-01', validTo: null },
    { id: 3, taxGroupId: BEER, rate: 10, validFrom: '2025-07-01', validTo: null },
  ];
  const taxRepo = {
    findEffective: async (ids: number[], day: string) =>
      rates.filter((r) => ids.includes(r.taxGroupId) && r.validFrom <= day && (r.validTo == null || r.validTo >= day)),
  };
  const audit = { record: async (e: AuditEntry) => void db.audit.push(e) };
  const clock = { now: () => db.now };
  const session = {
    async getForBilling(sid: number) {
      if (sid !== SESSION) throw new NotFoundException('Không tìm thấy phiên');
      return clone(db.session);
    },
    async markPaid() {
      db.session.status = 'PAID';
      db.markPaid++;
    },
    async markAwaitingPayment() {
      db.session.status = 'AWAITING_PAYMENT';
    },
    getUnservedLines: async () => clone(db.unserved),
    isItemsChecked: async () => false,
    countPrebillPrint: async () => ++db.printed,
    listForCheckout: async () => [],
  };
  const catalog = { getSaleUnits: async (ids: number[]) => clone(db.units.filter((u) => ids.includes(u.id))) };
  const notifier = { notifyRole: (role: Role, event: RealtimeEvent) => void db.notified.push({ role, event }) };
  const currentShift = {
    async findOpen(staffId: number) {
      return db.shiftOpen ? { id: db.shiftId, staffId, supervisorId: 9, areaIds: [] } : null;
    },
    isOpen: async (id: number) => !db.closedShifts.includes(id),
    async require(staffId: number) {
      const shift = await this.findOpen(staffId);
      if (!shift) throw new ForbiddenException('Bạn chưa nhận ca');
      return shift;
    },
  };
  const params = {
    get: async (code: string) =>
      code === 'P20' ? { ...db.transferAccount } : code === 'P05' ? { ...db.discountLimit } : { minutes: 5 },
  };

  const calc = new BillingCalculator();
  const taxRates = new TaxRateService(prisma as never, taxRepo as never, audit as never, clock as never, {} as never);
  const invoices = new InvoiceService(
    prisma as never, invoiceRepo as never, paymentRepo as never, calc, taxRates, audit as never, clock as never,
    session, catalog, { hasPending: async () => db.pendingReturns, needsCheck: async () => db.needsCheck }, currentShift as never,
  );
  const makePayments = (shift: CurrentShift | undefined) =>
    new PaymentService(
      prisma as never, invoiceRepo as never, paymentRepo as never, invoices, calc, audit as never, clock as never,
      params as never, session, notifier, shift,
    );
  const reports = new RevenueReportService(prisma as never, invoiceRepo as never, invoices, taxRates, session);
  const checkout = new CheckoutService(prisma as never, audit as never, params as never, currentShift, session, notifier, invoices);
  // UC-F04 A3 (BR-E16): PIN quản ca và phần đóng phiên của module session giả lập; closeWrittenOff ghi vào db.
  const credentials = {
    async verifySupervisorPin(supervisorId: number, pin: string) {
      if (pin !== '1234') throw new UnauthorizedException('PIN không đúng');
      return { id: supervisorId, username: 'quanca01', fullName: 'Quản ca', role: 'QUAN_CA' as Role };
    },
  };
  const closing = {
    notifyClosed: vi.fn(),
    async closeWrittenOff(sid: number, amount: number) {
      db.closedWrittenOff = { sessionId: sid, amount };
      db.session.status = 'CLOSED';
      return { sessionId: sid, tableIds: [1] };
    },
  };
  const writeOffs = new WriteOffService(
    prisma as never, invoiceRepo as never, paymentRepo as never, invoices, closing as never, credentials as never,
    audit as never, currentShift, session,
  );
  // UC-E04: giảm giá có phê duyệt P05, dùng chung bộ giả lập trên.
  const discounts = new DiscountService(
    prisma as never, invoiceRepo as never, paymentRepo as never, invoices, calc, params as never,
    credentials as never, audit as never, currentShift as never, makePayments(currentShift), clock as never, session,
  );
  return { db, invoices, payments: makePayments(currentShift), makePayments, reports, checkout, writeOffs, discounts };
}

/** CHECK payment_amount_check (migration 20261205120000_domain_model). */
function checkPayment(p: Payment) {
  const ok =
    p.amount > 0 && p.allocatedAmount >= 0 && p.excessAmount >= 0 &&
    p.allocatedAmount + p.excessAmount === p.amount &&
    (p.excessStatus == null) === (p.excessAmount === 0) &&
    (p.tenderedAmount == null || p.tenderedAmount - (p.changeAmount ?? 0) === p.amount);
  if (!ok) throw new Error(`Vi phạm payment_amount_check: ${JSON.stringify(p)}`);
}

let key = 0;
const cash = (invoiceVersion: number, tendered: number): RecordPaymentInput => ({
  method: 'CASH', tendered, invoiceVersion, requestKey: `key-${++key}-cash`,
});
const transfer = (invoiceVersion: number, amount?: number): RecordPaymentInput => ({
  method: 'BANK_TRANSFER', amount, invoiceVersion, requestKey: `key-${++key}-transfer`,
});

async function rejects(p: Promise<unknown>, type: new (...a: never[]) => Error, code?: string) {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(type);
  if (code) expect((e as ConflictException).getResponse()).toMatchObject({ code });
}

describe('CheckoutService.recordPrebillPrint (UC-E01 bước 9, BR-E05)', () => {
  it('đếm từng lần in và ghi nhật ký; phiếu cũ thì không đếm', async () => {
    const { db, checkout, invoices } = setup();
    db.session.status = 'AWAITING_PAYMENT';
    const { lineVersion, amountDue, paid } = await invoices.prebill(SESSION);
    const seen = { lineVersion, amountDue, paid };
    expect(await checkout.recordPrebillPrint(cashier, SESSION, seen)).toEqual({ printNo: 1 });
    expect(await checkout.recordPrebillPrint(cashier, SESSION, seen)).toEqual({ printNo: 2 });
    expect(db.audit.map((a) => [a.action, a.actorId, a.after])).toEqual([
      ['PREBILL_PRINTED', cashier.id, { printNo: 1 }],
      ['PREBILL_PRINTED', cashier.id, { printNo: 2 }],
    ]);
    await rejects(checkout.recordPrebillPrint(cashier, SESSION, { ...seen, lineVersion: lineVersion + 1 }), ConflictException, 'PREBILL_STALE');
    // Máy khác vừa giảm giá: món không đổi nhưng số tiền trên phiếu đã sai.
    await rejects(checkout.recordPrebillPrint(cashier, SESSION, { ...seen, amountDue: amountDue + 50_000 }), ConflictException, 'PREBILL_AMOUNT_CHANGED');
    await rejects(checkout.recordPrebillPrint(cashier, SESSION, { ...seen, amountDue: amountDue - 50_000, paid: paid - 50_000 }), ConflictException, 'PREBILL_AMOUNT_CHANGED');
    db.pendingReturns = true;
    await rejects(checkout.recordPrebillPrint(cashier, SESSION, seen), ConflictException, 'RETURN_PENDING');
    db.pendingReturns = false;
    db.session.status = 'SERVING';
    await rejects(checkout.recordPrebillPrint(cashier, SESSION, seen), ConflictException, 'PREBILL_STALE');
    expect(db.printed).toBe(2);
  });
});

describe('CheckoutService.requestPayment (UC-E01 bước 1–3)', () => {
  const pending: UnservedLine = { orderLineId: 9, item: 'Nem chua rán (đĩa)', qty: 2, status: 'IN_PROGRESS' };

  it('BR-E01: phiên sang Chờ thanh toán, ghi nhật ký và báo thu ngân; gọi lại không ghi thêm', async () => {
    const { db, checkout } = setup();
    db.session.status = 'SERVING';
    expect(await checkout.requestPayment(cashier, SESSION)).toEqual({ sessionId: SESSION, unserved: [], itemsChecked: false });
    await checkout.requestPayment(cashier, SESSION);
    expect(db.session.status).toBe('AWAITING_PAYMENT');
    expect(db.audit.map((a) => a.action)).toEqual(['PAYMENT_REQUESTED']);
    expect(db.notified).toEqual([
      { role: 'THU_NGAN', event: { type: 'session.awaiting_payment', sessionId: SESSION } },
    ]);
  });

  it('A1: còn món chưa phục vụ thì liệt kê, chưa cho lập tạm tính và hóa đơn (BR-E01)', async () => {
    const { db, checkout, invoices } = setup();
    db.session.status = 'SERVING';
    db.unserved = [pending];
    expect((await checkout.requestPayment(cashier, SESSION)).unserved).toEqual([pending]);
    expect(db.session.status).toBe('AWAITING_PAYMENT');
    await rejects(invoices.prebill(SESSION), ConflictException, 'UNSERVED_LINES');
    await rejects(invoices.openForSession(cashier, SESSION), ConflictException, 'UNSERVED_LINES');
    expect(db.invoices).toEqual([]);
  });

  it('phiên đã thanh toán thì 409; chưa nhận ca thì 403 (BR-F01)', async () => {
    const { db, checkout } = setup();
    db.session.status = 'PAID';
    await rejects(checkout.requestPayment(cashier, SESSION), ConflictException, 'SESSION_NOT_BILLABLE');
    db.session.status = 'SERVING';
    db.shiftOpen = false;
    await rejects(checkout.requestPayment(cashier, SESSION), ForbiddenException);
    expect(db.session.status).toBe('SERVING');
  });
});

describe('InvoiceService.openForSession (UC-E02 bước 1–2)', () => {
  it('lập hóa đơn Mở từ các dòng có thành tiền > 0, ghi basedOnLineVersion (BR-E05) và nhật ký', async () => {
    const { db, invoices } = setup();
    db.session.lines.push(line(3, 20, 20_000, 2, { qtyReturned: 2 })); // trả hết: thành tiền 0
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices).toHaveLength(1);
    const v = r.invoices[0];
    expect(v).toMatchObject({
      code: `HD${SESSION}N1`, status: 'OPEN', version: 0, basedOnLineVersion: 1, stale: false,
      subtotal: 1_000_000, amountDue: 1_000_000, paid: 0, remaining: 1_000_000, taxLines: null,
    });
    expect(v.lines.map((l) => [l.orderLineId, l.name, l.amount])).toEqual([
      [1, 'Lẩu (nồi)', 600_000],
      [2, 'Bia chai', 400_000],
    ]);
    expect(db.audit.map((a) => a.action)).toEqual(['INVOICE_OPENED']);
  });

  it('BR-E01: phiên chưa Chờ thanh toán thì 409, không lập gì', async () => {
    const { db, invoices } = setup();
    db.session.status = 'SERVING';
    await rejects(invoices.openForSession(cashier, SESSION), ConflictException, 'SESSION_NOT_AWAITING_PAYMENT');
    expect(db.invoices).toEqual([]);
  });

  it('mở lại khi dòng món không đổi: cùng hóa đơn, không tăng phiên bản', async () => {
    const { db, invoices } = setup();
    await invoices.openForSession(cashier, SESSION);
    const again = await invoices.openForSession(cashier, SESSION);
    expect(db.invoices).toHaveLength(1);
    expect(again.invoices[0]).toMatchObject({ id: 1, version: 0 });
  });

  it('A7, BR-E05: hóa đơn Mở lập theo dòng món cũ thì lập lại dòng và số phải trả, tăng version', async () => {
    const { db, invoices } = setup();
    await invoices.openForSession(cashier, SESSION);
    db.session.lines[0].qtyWaived = 1; // miễn một nồi lẩu
    db.session.lineVersion = 2;
    expect((await invoices.view(1)).stale).toBe(true);
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices[0]).toMatchObject({ id: 1, version: 1, basedOnLineVersion: 2, amountDue: 700_000, stale: false });
    expect(db.audit.map((a) => a.action)).toEqual(['INVOICE_OPENED', 'INVOICE_RECALCULATED']);
  });

  it('BR-B01 (#67): hóa đơn Trả một phần giữ nguyên dòng món, món gọi thêm vào hóa đơn mới, không 409', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 300_000));
    db.session.lines.push(line(3, 20, 20_000, 5)); // gọi thêm 5 chai
    db.session.lineVersion = 2;
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices.map((i) => [i.id, i.status, i.amountDue, i.remaining])).toEqual([
      [1, 'PARTIALLY_PAID', 1_000_000, 700_000],
      [2, 'OPEN', 100_000, 100_000],
    ]);
    expect(db.invoices[0].lines.map((l) => l.orderLineId)).toEqual([1, 2]);
    // vẫn thu tiếp hóa đơn cũ theo dòng đã chốt (không kiểm lineVersion)
    const res = await payments.record(cashier, 1, cash(r.invoices[0].version, 700_000));
    expect(res.invoice.status).toBe('PAID');
    expect(db.markPaid).toBe(0); // hóa đơn 2 chưa trả (BR-E14)
  });

  it('BR-E14, BR-B01: gọi thêm chưa lập hóa đơn mới, thu nốt hóa đơn cũ thì phiên không sang Đã thanh toán', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 300_000));
    db.session.lines.push(line(3, 20, 20_000, 2)); // gọi thêm 2 cốc, đã phục vụ, chưa thuộc hóa đơn nào
    db.session.lineVersion = 2;
    db.session.status = 'SERVING';
    const res = await payments.record(cashier, 1, cash(db.invoices[0].version, 700_000));
    expect(res.invoice.status).toBe('PAID');
    expect(db.markPaid).toBe(0); // còn 40.000 chưa tính tiền (BR-E16)
    expect(db.session.status).toBe('SERVING');
    // lập hóa đơn cho phần gọi thêm, thu đủ thì phiên mới Đã thanh toán
    db.session.status = 'AWAITING_PAYMENT';
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices.map((i) => [i.id, i.amountDue])).toEqual([[2, 40_000]]);
    await payments.record(cashier, 2, cash(r.invoices[0].version, 40_000));
    expect(db.markPaid).toBe(1);
  });

  it('BR-E14: trả đủ rồi gọi thêm, phần gọi thêm miễn hết thì mở hóa đơn đưa phiên về Đã thanh toán', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 1_000_000));
    db.session.lines.push(line(3, 20, 20_000, 2, { qtyWaived: 1 }));
    db.session.lineVersion = 2;
    db.session.status = 'AWAITING_PAYMENT';
    await invoices.openForSession(cashier, SESSION);
    expect(db.markPaid).toBe(1); // còn 20.000 chưa thu: chỉ có lần thu đầu
    db.session.lines[2].qtyWaived = 2;
    db.session.lineVersion = 3;
    expect((await invoices.openForSession(cashier, SESSION)).invoices.every((i) => i.remaining === 0)).toBe(true);
    expect(db.markPaid).toBe(2);
    expect(db.session.status).toBe('PAID');
  });

  it('BR-E16: chưa thu đồng nào mà không còn gì phải trả thì không tự sang Đã thanh toán', async () => {
    const { db, invoices } = setup();
    db.session.lines = [line(3, 20, 20_000, 2, { qtyWaived: 2 })];
    expect((await invoices.openForSession(cashier, SESSION)).invoices).toEqual([]);
    expect(db.markPaid).toBe(0);
  });

  it('BR-E14, BR-E01: gọi thêm chưa phục vụ, thu nốt hóa đơn cũ thì phiên không sang Đã thanh toán', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 300_000));
    db.session.lines.push(line(3, 20, 20_000, 0)); // gọi thêm 2 cốc, bếp chưa mang ra
    db.unserved = [{ orderLineId: 3, item: 'Bia (cốc)', qty: 2, status: 'SENT' }];
    db.session.lineVersion = 2;
    db.session.status = 'SERVING';
    await payments.record(cashier, 1, cash(db.invoices[0].version, 700_000));
    expect(db.markPaid).toBe(0);
  });
});

describe('InvoiceService.prebill (UC-E01 bước 8–9)', () => {
  it('tính tạm tính, thuế tham khảo theo thời điểm lập (V1), không ghi gì (BR-E05)', async () => {
    const { db, invoices } = setup();
    db.session.status = 'SERVING';
    const pb = await invoices.prebill(SESSION);
    expect(pb).toMatchObject({ lineVersion: 1, at: db.now, subtotal: 1_000_000, amountDue: 1_000_000, paid: 0, remaining: 1_000_000 });
    expect(pb.taxLines.map((t) => [t.taxGroupId, t.rate, t.taxAmount])).toEqual([[FOOD, 8, 44_444], [BEER, 10, 36_364]]);
    expect(db.invoices).toEqual([]);
    expect(db.audit).toEqual([]);
  });

  it('trừ số đã thu của hóa đơn Trả một phần; bỏ dòng thuộc hóa đơn đã thanh toán', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 400_000));
    expect(await invoices.prebill(SESSION)).toMatchObject({ amountDue: 1_000_000, paid: 400_000, remaining: 600_000 });
    await payments.record(cashier, 1, cash(1, 600_000));
    db.session = { status: 'SERVING', lineVersion: 2, lines: [...db.session.lines, line(3, 20, 20_000, 3)] };
    expect(await invoices.prebill(SESSION)).toMatchObject({ subtotal: 60_000, paid: 0, remaining: 60_000 });
  });

  it('phiên đã thanh toán thì 409', async () => {
    const { db, invoices } = setup();
    db.session.status = 'PAID';
    await rejects(invoices.prebill(SESSION), ConflictException, 'SESSION_NOT_BILLABLE');
  });

  it('chưa kiểm đồ với khách thì chưa lập tạm tính, hóa đơn (BR-E02)', async () => {
    const { db, invoices } = setup();
    db.needsCheck = true;
    await rejects(invoices.prebill(SESSION), ConflictException, 'ITEMS_NOT_CHECKED');
    expect(await invoices.prebill(SESSION, true)).toMatchObject({ remaining: 1_000_000 }); // BR-E16: khách đã bỏ về
    await rejects(invoices.openForSession(cashier, SESSION), ConflictException, 'ITEMS_NOT_CHECKED');
    expect(db.invoices).toEqual([]);
    db.needsCheck = false;
    const { invoices: opened } = await invoices.openForSession(cashier, SESSION);
    db.needsCheck = true; // khách gọi thêm sau khi lập hóa đơn
    await rejects(
      invoices.split(cashier, SESSION, { mode: 'EQUAL', count: 2, invoices: opened.map((i) => ({ id: i.id, version: i.version })) }),
      ConflictException, 'ITEMS_NOT_CHECKED',
    );
  });

  it('A5: còn đồ trả chờ quầy bia xác nhận thì chưa lập tạm tính, hóa đơn (BR-C08, BR-E02)', async () => {
    const { db, invoices } = setup();
    db.pendingReturns = true;
    await rejects(invoices.prebill(SESSION), ConflictException, 'RETURN_PENDING');
    await rejects(invoices.openForSession(cashier, SESSION), ConflictException, 'RETURN_PENDING');
    expect(db.invoices).toEqual([]);
    db.pendingReturns = false; // quầy đã xác nhận hoặc nhân viên rút yêu cầu
    expect((await invoices.prebill(SESSION)).amountDue).toBe(1_000_000);
  });
});

describe('PaymentService – đồ trả còn chờ quầy bia (BR-E02)', () => {
  it('hóa đơn Mở thì chưa thu, chưa xác nhận chuyển khoản; quầy xử lý xong thì thu được', async () => {
    const { db, invoices, payments } = setup();
    const { invoices: [inv] } = await invoices.openForSession(cashier, SESSION);
    const { payment } = await payments.record(cashier, inv.id, transfer(inv.version));
    db.pendingReturns = true;
    const { version } = db.invoices[0];
    await rejects(payments.record(cashier, inv.id, cash(version, 1_000_000)), ConflictException, 'RETURN_PENDING');
    await rejects(payments.confirmTransfer(cashier, payment.id, 1_000_000), ConflictException, 'RETURN_PENDING');
    expect(db.payments.map((p) => p.status)).toEqual(['PENDING']);
    db.pendingReturns = false;
    expect((await payments.confirmTransfer(cashier, payment.id, 1_000_000)).invoice.status).toBe('PAID');
  });
});

describe('PaymentService.record – tiền mặt (UC-E02 luồng chính)', () => {
  it('đủ tiền: Đã thanh toán, tiền thối, issuedAt, chốt thuế (V1), phiên Đã thanh toán (BR-E14), gắn ca (BR-F06)', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    const r = await payments.record(cashier, 1, cash(0, 1_200_000));
    expect(r.change).toBe(200_000);
    expect(r.payment).toMatchObject({ method: 'CASH', status: 'SUCCEEDED', amount: 1_000_000, allocatedAmount: 1_000_000, tenderedAmount: 1_200_000, changeAmount: 200_000 });
    expect(db.payments[0].shiftId).toBe(7);
    expect(r.invoice).toMatchObject({ status: 'PAID', paid: 1_000_000, remaining: 0, issuedAt: db.now, version: 1 });
    expect(r.invoice.taxLines!.map((t) => t.taxAmount)).toEqual([44_444, 36_364]);
    expect(db.markPaid).toBe(1);
    expect(db.audit.map((a) => a.action)).toEqual(['INVOICE_OPENED', 'PAYMENT_RECORDED']);
  });

  it('A3, BR-E08: đưa thiếu thì ghi như một phần, hóa đơn Trả một phần, phiên chưa đổi', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    const r = await payments.record(cashier, 1, cash(0, 400_000));
    expect(r.change).toBe(0);
    expect(r.invoice).toMatchObject({ status: 'PARTIALLY_PAID', paid: 400_000, remaining: 600_000, issuedAt: null });
    expect(db.markPaid).toBe(0);
  });

  it('BR-H02: hóa đơn sang Đã thanh toán từ 00:00 01/01/2027 tính đồ ăn 10% (V2), khách vẫn trả 1.000.000', async () => {
    const { db, invoices, payments } = setup();
    db.now = new Date(2026, 11, 31, 23, 50);
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 500_000));
    db.now = new Date(2027, 0, 1, 0, 0);
    const r = await payments.record(cashier, 1, cash(1, 500_000));
    expect(r.invoice.amountDue).toBe(1_000_000);
    expect(r.invoice.taxLines!.map((t) => [t.rate, t.taxAmount, t.netAmount])).toEqual([[10, 54_545, 545_455], [10, 36_364, 363_636]]);
  });
});

describe('PaymentService.record – đồng thời và chống trùng (A6, A7, BR-E12, BR-E05)', () => {
  it('gửi lại cùng mã chống trùng: trả giao dịch cũ, không ghi thêm', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    const input = cash(0, 400_000);
    const a = await payments.record(cashier, 1, input);
    const b = await payments.record(cashier, 1, input);
    expect(b.payment.id).toBe(a.payment.id);
    expect(db.payments).toHaveLength(1);
    expect(db.audit.filter((x) => x.action === 'PAYMENT_RECORDED')).toHaveLength(1);
  });

  it('mã chống trùng đã dùng cho hóa đơn khác thì 409', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    const input = cash(0, 100_000);
    await payments.record(cashier, 1, input);
    db.invoices.push({ ...structuredClone(db.invoices[0]), id: 2, code: 'HD5N2' });
    await rejects(payments.record(cashier, 2, input), ConflictException, 'REQUEST_KEY_REUSED');
  });

  it('A6: phiên bản hóa đơn đã đổi (thu ngân khác vừa ghi) thì 409 INVOICE_CHANGED, không ghi gì', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 100_000)); // version 0 → 1
    await rejects(payments.record(cashier, 1, cash(0, 900_000)), ConflictException, 'INVOICE_CHANGED');
    expect(db.payments).toHaveLength(1);
  });

  it('A7: dòng món đổi sau khi lập hóa đơn chưa có giao dịch thì 409 LINES_CHANGED, hoàn tác cả phiên bản', async () => {
    const { db, invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    db.session.lineVersion = 2;
    await rejects(payments.record(cashier, 1, cash(0, 1_000_000)), ConflictException, 'LINES_CHANGED');
    expect(db.invoices[0].version).toBe(0);
    expect(db.payments).toEqual([]);
  });

  it('hóa đơn đã thanh toán thì 409 INVOICE_PAID (BR-E15)', async () => {
    const { invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 1_000_000));
    await rejects(payments.record(cashier, 1, cash(1, 10_000)), ConflictException, 'INVOICE_PAID');
  });

  it('BR-F01: chưa nhận ca thì 403, không ghi; chưa ghép CurrentShift thì 503', async () => {
    const { db, invoices, payments, makePayments } = setup();
    await invoices.openForSession(cashier, SESSION);
    db.shiftOpen = false;
    await rejects(payments.record(cashier, 1, cash(0, 1_000_000)), ForbiddenException);
    expect(db.payments).toEqual([]);
    await rejects(makePayments(undefined).record(cashier, 1, cash(0, 1_000_000)), ServiceUnavailableException);
  });

  it('BR-F01: hết ca thì không lập, tách, gộp hóa đơn, không xác nhận hay đánh dấu thất bại chuyển khoản', async () => {
    const { db, invoices, payments } = setup();
    db.shiftOpen = false;
    await rejects(invoices.openForSession(cashier, SESSION), ForbiddenException);
    expect(db.invoices).toEqual([]);
    db.shiftOpen = true;
    const r = await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, transfer(r.invoices[0].version, 1_000_000));
    db.shiftOpen = false;
    const refs = r.invoices.map((i) => ({ id: i.id, version: i.version }));
    await rejects(invoices.split(cashier, SESSION, { invoices: refs, parts: [[{ orderLineId: 1, quantity: 1 }]] } as never), ForbiddenException);
    await rejects(invoices.mergeSplit(cashier, SESSION, refs), ForbiddenException);
    await rejects(payments.confirmTransfer(cashier, 1, 1_000_000), ForbiddenException);
    await rejects(payments.markFailed(cashier, 1), ForbiddenException);
    expect(db.payments[0].status).toBe('PENDING');
    expect(db.invoices[0].status).toBe('OPEN');
  });

  it('thẻ (A2): trùng mã tham chiếu POS thì 409; vượt còn phải trả thì 400', async () => {
    const { invoices, payments } = setup();
    await invoices.openForSession(cashier, SESSION);
    const card = (v: number, amount: number, reference: string): RecordPaymentInput => ({
      method: 'CARD', amount, reference, invoiceVersion: v, requestKey: `key-${++key}-card`,
    });
    await rejects(payments.record(cashier, 1, card(0, 1_000_001, 'POS1')), BadRequestException);
    const r = await payments.record(cashier, 1, card(0, 300_000, 'POS1'));
    expect(r.invoice.status).toBe('PARTIALLY_PAID');
    await rejects(payments.record(cashier, 1, card(1, 300_000, 'POS1')), ConflictException, 'DUPLICATE_REFERENCE');
  });
});

describe('PaymentService – chuyển khoản (A1, A4, BR-E09, BR-E11)', () => {
  async function invoiceOf(amount: number) {
    const ctx = setup();
    ctx.db.session.lines = [line(1, 10, amount, 1)];
    await ctx.invoices.openForSession(cashier, SESSION);
    return ctx;
  }

  it('V7 hỗn hợp: tiền mặt 400.000 → chuyển khoản 550.000 Chờ xác nhận chưa tính vào đã thu → xác nhận thì Đã thanh toán', async () => {
    const { db, payments } = await invoiceOf(950_000);
    let r = await payments.record(cashier, 1, cash(0, 400_000));
    expect(r.invoice).toMatchObject({ status: 'PARTIALLY_PAID', paid: 400_000, remaining: 550_000 });

    r = await payments.record(cashier, 1, transfer(r.invoice.version)); // mặc định bằng còn phải trả
    expect(r.payment).toMatchObject({ method: 'BANK_TRANSFER', status: 'PENDING', amount: 550_000 });
    expect(r.qr).toEqual({ amount: 550_000, content: `HD${SESSION}N1` });
    expect(r.invoice).toMatchObject({ status: 'PARTIALLY_PAID', paid: 400_000, remaining: 550_000 });

    r = await payments.confirmTransfer(cashier, r.payment.id, 550_000);
    expect(r.payment).toMatchObject({ status: 'SUCCEEDED', allocatedAmount: 550_000, excessAmount: 0, excessStatus: null });
    expect(r.invoice).toMatchObject({ status: 'PAID', paid: 950_000, remaining: 0 });
    expect(db.markPaid).toBe(1);
    expect(db.notified).toEqual([]);
  });

  it('A1.1 (BR-E11): mã QR của chuyển khoản đang chờ ghi số tiền, nội dung là mã hóa đơn, tài khoản P20; hết chờ thì không cấp', async () => {
    const { db, payments } = await invoiceOf(390_000);
    const t = await payments.record(cashier, 1, transfer(0, 300_000));
    const qr = await payments.transferQr(t.payment.id);
    expect(qr).toMatchObject({
      paymentId: t.payment.id, amount: 300_000, content: `HD${SESSION}N1`,
      bankBin: '970436', accountNo: '0123456789', accountName: 'BIA HOI TU LO DEMO', demo: true,
    });
    expect(qr.payload).toContain('5406300000');
    const code = `HD${SESSION}N1`;
    expect(qr.payload).toContain(`08${String(code.length).padStart(2, '0')}${code}`);

    db.transferAccount.bankBin = '97'; // quản ca nhập sai P20
    await rejects(payments.transferQr(t.payment.id), BadRequestException);
    db.transferAccount.bankBin = '970436';

    const c = await payments.record(cashier, 1, cash(t.invoice.version, 100_000));
    await rejects(payments.transferQr(c.payment.id), ConflictException, 'NOT_TRANSFER');
    await payments.confirmTransfer(cashier, t.payment.id, 300_000);
    await rejects(payments.transferQr(t.payment.id), ConflictException, 'TRANSFER_NOT_PENDING');
    await rejects(payments.transferQr(999), NotFoundException);
  });

  it('A4 hỗn hợp (#35): chuyển khoản 600.000 đang chờ, tiền mặt 400.000 còn lại; chỉ Đã thanh toán khi chuyển khoản về', async () => {
    const { db, payments } = await invoiceOf(1_000_000);
    const t = await payments.record(cashier, 1, transfer(0, 600_000));
    expect(t.invoice).toMatchObject({ status: 'OPEN', paid: 0, remaining: 1_000_000 }); // chờ xác nhận chưa tính (BR-E11)
    const c = await payments.record(cashier, 1, cash(t.invoice.version, 400_000));
    expect(c.change).toBe(0);
    expect(c.invoice).toMatchObject({ status: 'PARTIALLY_PAID', paid: 400_000 });
    expect(db.markPaid).toBe(0);
    const r = await payments.confirmTransfer(cashier, t.payment.id, 600_000);
    expect(r.invoice).toMatchObject({ status: 'PAID', paid: 1_000_000, remaining: 0 });
    expect(db.markPaid).toBe(1);
  });

  it('BR-E11: tiền mặt khi còn chuyển khoản chờ: thối theo còn phải trả chưa trừ khoản chờ, phần chuyển về sau thành dư', async () => {
    const { payments } = await invoiceOf(1_000_000);
    const t = await payments.record(cashier, 1, transfer(0, 600_000));
    const c = await payments.record(cashier, 1, cash(t.invoice.version, 500_000));
    expect(c.change).toBe(0); // màn hình phải báo trước, không hiện tiền thối 100.000 (#35)
    const r = await payments.confirmTransfer(cashier, t.payment.id, 600_000);
    expect(r.payment).toMatchObject({ allocatedAmount: 500_000, excessAmount: 100_000, excessStatus: 'AWAITING_REFUND' });
  });

  it('V8 chuyển dư: phân bổ 100.000, dư 20.000 Chờ hoàn, báo quản ca; xác nhận lại không ghi thêm', async () => {
    const { db, payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0));
    const r = await payments.confirmTransfer(cashier, t.payment.id, 120_000);
    expect(r.payment).toMatchObject({ amount: 120_000, allocatedAmount: 100_000, excessAmount: 20_000, excessStatus: 'AWAITING_REFUND' });
    expect(r.invoice).toMatchObject({ status: 'PAID', paid: 100_000 });
    expect(r.invoice.taxLines![0].taxableAmount).toBe(100_000); // phần dư không vào doanh thu tính thuế
    expect(db.notified).toEqual([
      { role: 'QUAN_CA', event: { type: 'TRANSFER_EXCESS', paymentId: t.payment.id, invoiceCode: `HD${SESSION}N1`, excess: 20_000 } },
    ]);
    const again = await payments.confirmTransfer(cashier, t.payment.id, 120_000);
    expect(again.payment.id).toBe(t.payment.id);
    expect(db.notified).toHaveLength(1);
    expect(db.audit.filter((a) => a.action === 'TRANSFER_CONFIRMED')).toHaveLength(1);
  });

  it('hóa đơn đã đủ bằng cách khác trong lúc chờ: cả khoản chuyển về là phần dư Chờ hoàn', async () => {
    const { payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0));
    await payments.record(cashier, 1, cash(1, 100_000));
    const r = await payments.confirmTransfer(cashier, t.payment.id, 100_000);
    expect(r.payment).toMatchObject({ allocatedAmount: 0, excessAmount: 100_000, excessStatus: 'AWAITING_REFUND' });
  });

  it('A7 khi xác nhận: hóa đơn chưa có giao dịch thành công mà dòng món đổi thì tính lại rồi phân bổ', async () => {
    const { db, payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0));
    db.session.lines[0].qtyServed = 2; // phục vụ thêm một phần → 200.000
    db.session.lineVersion = 2;
    const r = await payments.confirmTransfer(cashier, t.payment.id, 100_000);
    expect(r.invoice).toMatchObject({ status: 'PARTIALLY_PAID', amountDue: 200_000, paid: 100_000, basedOnLineVersion: 2 });
  });

  it('BR-E02: xác nhận chuyển khoản khi món gọi thêm chưa kiểm đồ thì món đó ở ngoài hóa đơn, phiên chưa trả đủ', async () => {
    const { db, payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0));
    db.session.lines.push({ ...db.session.lines[0], orderLineId: 99 });
    db.session.lineVersion = 2;
    db.needsCheck = true;
    const r = await payments.confirmTransfer(cashier, t.payment.id, 100_000);
    expect(r.invoice).toMatchObject({ status: 'PAID', amountDue: 100_000 });
    expect(db.invoices[0].lines.map((l) => l.orderLineId)).toEqual([1]);
    expect(db.session.status).not.toBe('PAID');
  });

  it('số tiền chuyển khoản vượt còn phải trả thì 400', async () => {
    const { payments } = await invoiceOf(100_000);
    await rejects(payments.record(cashier, 1, transfer(0, 100_001)), BadRequestException);
  });

  it('A1.4: khách đổi phương thức → Thất bại, không tính vào đã thu; không xác nhận được nữa', async () => {
    const { db, payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0));
    const f = await payments.markFailed(cashier, t.payment.id);
    expect(f.payment.status).toBe('FAILED');
    expect(f.invoice).toMatchObject({ status: 'OPEN', paid: 0, remaining: 100_000 });
    await rejects(payments.confirmTransfer(cashier, t.payment.id, 100_000), ConflictException, 'PAYMENT_FAILED');
    const c = await payments.record(cashier, 1, cash(db.invoices[0].version, 100_000));
    await rejects(payments.markFailed(cashier, c.payment.id), ConflictException, 'NOT_TRANSFER');
  });

  it('giao dịch thành công thì không đánh dấu Thất bại được', async () => {
    const { payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0));
    await payments.confirmTransfer(cashier, t.payment.id, 100_000);
    await rejects(payments.markFailed(cashier, t.payment.id), ConflictException, 'PAYMENT_SUCCEEDED');
  });

  it('BR-F09: ca 7 đã chốt, ca 8 xác nhận chuyển khoản của ca 7 thì bản chốt ca 7 không đổi, ca 8 ghi điều chỉnh (#123)', async () => {
    const { db, payments } = await invoiceOf(130_000);
    const c = await payments.record(cashier, 1, cash(0, 100_000));
    const t = await payments.record(cashier, 1, transfer(c.invoice.version, 30_000));
    const lost = await payments.record(cashier, 1, transfer(t.invoice.version, 30_000)); // khoản thứ hai, sau này thất bại
    const closed7 = { id: 7, endedAt: new Date(db.now.getTime() + 60_000) };
    const atClose = await payments.getShiftLedger({ id: 7 });
    expect(atClose.byMethod).toEqual({ CASH: 100_000, BANK_TRANSFER: 0, CARD: 0 });
    expect(atClose.pendingTransfers.map((p) => p.paymentId)).toEqual([t.payment.id, lost.payment.id]);

    // Ca 7 chốt; thu ngân khác ở ca 8 xác nhận một khoản, đánh dấu thất bại khoản kia.
    db.now = new Date(db.now.getTime() + 10 * 60_000);
    db.closedShifts.push(7);
    db.shiftId = 8;
    await payments.confirmTransfer(cashier, t.payment.id, 30_000);
    await payments.markFailed(cashier, lost.payment.id);
    expect(db.payments.find((p) => p.id === t.payment.id)).toMatchObject({ shiftId: 7, settledShiftId: 8 });

    const after = await payments.getShiftLedger(closed7);
    expect(after.byMethod).toEqual(atClose.byMethod);
    expect(after.pendingTransfers.map((p) => p.paymentId)).toEqual([t.payment.id, lost.payment.id]);
    expect(after.lateTransfers).toEqual([]);

    const shift8 = await payments.getShiftLedger({ id: 8 });
    expect(shift8.byMethod).toEqual({ CASH: 0, BANK_TRANSFER: 30_000, CARD: 0 });
    expect(shift8.pendingTransfers).toEqual([]);
    expect(shift8.lateTransfers).toMatchObject([{ paymentId: t.payment.id, amount: 30_000, fromShiftId: 7 }]);
    expect(db.audit.at(-2)).toMatchObject({ action: 'TRANSFER_CONFIRMED', after: { shiftId: 7, settledShiftId: 8 } });
  });

  it('BR-F09: ca tạo còn Mở, quản ca hay thu ngân khác xác nhận hộ thì vẫn tính cho ca tạo, không ghi điều chỉnh (review #147)', async () => {
    const { db, payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0, 30_000));
    db.shiftId = 9; // ca của người xác nhận hộ; ca 7 vẫn Mở
    await payments.confirmTransfer(cashier, t.payment.id, 30_000);
    expect(db.payments[0]).toMatchObject({ shiftId: 7, settledShiftId: null });
    const l7 = await payments.getShiftLedger({ id: 7 });
    expect(l7.byMethod.BANK_TRANSFER).toBe(30_000);
    expect(l7.pendingTransfers).toEqual([]);
    const l9 = await payments.getShiftLedger({ id: 9 });
    expect(l9.byMethod.BANK_TRANSFER).toBe(0);
    expect(l9.lateTransfers).toEqual([]);
  });

  it('BR-F09: xác nhận trong chính ca tạo thì tính vào ca đó như cũ, không ghi điều chỉnh', async () => {
    const { db, payments } = await invoiceOf(100_000);
    const t = await payments.record(cashier, 1, transfer(0, 100_000));
    await payments.confirmTransfer(cashier, t.payment.id, 100_000);
    expect(db.payments[0]).toMatchObject({ shiftId: 7, settledShiftId: null });
    const l = await payments.getShiftLedger({ id: 7 });
    expect(l.byMethod.BANK_TRANSFER).toBe(100_000);
    expect(l.pendingTransfers).toEqual([]);
    expect(l.lateTransfers).toEqual([]);
  });

  it('BR-E11: chỉ báo quản ca các giao dịch Chờ xác nhận quá P08 (5 phút)', async () => {
    const { db, payments } = await invoiceOf(300_000);
    const old = await payments.record(cashier, 1, transfer(0, 100_000));
    db.now = new Date(db.now.getTime() + 4 * 60_000);
    await payments.record(cashier, 1, transfer(db.invoices[0].version, 100_000));
    db.now = new Date(db.now.getTime() + 2 * 60_000); // cái đầu đã 6 phút, cái sau 2 phút
    expect(await payments.flagOverdueTransfers()).toBe(1);
    expect(db.notified[0]).toMatchObject({ role: 'QUAN_CA', event: { type: 'TRANSFER_OVERDUE', paymentId: old.payment.id } });
  });
});

describe('RevenueReportService (UC-H01 A4, BR-H14)', () => {
  it('chỉ hóa đơn Đã thanh toán có thời điểm lập trong khoảng; thuế theo issuedAt của từng hóa đơn', async () => {
    const { db, invoices, payments, reports } = setup();
    db.now = new Date(2026, 11, 31, 22, 0);
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 1_000_000)); // 31/12: đồ ăn 8%
    // gọi thêm sau khi trả (BR-B01): hóa đơn 2, thanh toán 01/01/2027 → đồ ăn 10%
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [...db.session.lines, line(3, 10, 110_000, 1)] };
    db.now = new Date(2027, 0, 1, 0, 30);
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 2, cash(0, 110_000));
    // hóa đơn 3 còn Mở: không vào báo cáo
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 3, lines: [...db.session.lines, line(4, 20, 20_000, 1)] };
    await invoices.openForSession(cashier, SESSION);

    const r = await reports.revenueByTaxGroup('2026-12-31', '2027-01-01');
    expect(r.rows.map((x) => [x.taxGroupId, x.rate, x.invoiceCount, x.grossAmount, x.taxAmount])).toEqual([
      [FOOD, 8, 1, 600_000, 44_444],
      [FOOD, 10, 1, 110_000, 10_000],
      [BEER, 10, 1, 400_000, 36_364],
    ]);
    expect(r.total).toMatchObject({ invoiceCount: 2, grossAmount: 1_110_000, taxAmount: 90_808 });

    const onlyNewYear = await reports.revenueByTaxGroup('2027-01-01', '2027-01-01');
    expect(onlyNewYear.total).toMatchObject({ invoiceCount: 1, grossAmount: 110_000 });
    expect(localDate(db.invoices[1].issuedAt!)).toBe('2027-01-01');
  });

  it('BR-E15, BR-G09: sửa giá hoàn vỏ, nhóm thuế, tên đơn vị bán sau khi thu không đổi hóa đơn đã thu và báo cáo thuế (#120)', async () => {
    const { db, invoices, payments, reports } = setup();
    db.units.push({ id: 30, name: 'Két bia (20 chai)', taxGroupId: BEER, bottlesPerUnit: 20, refundPerBottle: 5_000 });
    // đồ ăn 300.000; két 200.000 trả 1 chai, hoàn 5.000 → 195.000
    db.session.lines = [line(1, 10, 300_000, 1), line(2, 30, 200_000, 1, { bottlesReturned: 1 })];
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 495_000));
    // gọi thêm sau khi trả (BR-B01): hóa đơn 2 chưa trả, vẫn theo danh mục hiện tại
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [...db.session.lines, line(3, 30, 200_000, 1, { bottlesReturned: 1 })] };
    await invoices.openForSession(cashier, SESSION);
    const day = localDate(db.now);
    const before = { view: await invoices.view(1), report: await reports.revenueByTaxGroup(day, day) };
    expect(before.view).toMatchObject({ status: 'PAID', amountDue: 495_000 });
    expect(db.invoices[0].lines).toMatchObject([
      { orderLineId: 1, amount: 300_000, taxGroupId: FOOD, name: 'Lẩu (nồi)' },
      { orderLineId: 2, amount: 195_000, taxGroupId: BEER, name: 'Két bia (20 chai)' },
    ]);

    // quản ca sửa danh mục sau khi thu
    Object.assign(db.units.find((u) => u.id === 30)!, { refundPerBottle: 8_000, taxGroupId: FOOD, name: 'Két bia mới' });
    db.units.find((u) => u.id === 10)!.name = 'Lẩu thái';

    expect(await invoices.view(1)).toEqual(before.view);
    expect(await reports.revenueByTaxGroup(day, day)).toEqual(before.report);
    // hóa đơn trả trước khi có cột chốt thành tiền: tính lại tiền nhưng vẫn giữ nhóm thuế đã ghi (BR-H13)
    for (const l of db.invoices[0].lines) l.amount = null;
    const old = await reports.revenueByTaxGroup(day, day);
    expect(old.rows.map((r) => r.taxGroupId)).toEqual(before.report.rows.map((r) => r.taxGroupId));
    // hóa đơn chưa trả thì tính theo danh mục mới
    expect((await invoices.view(2)).lines).toMatchObject([{ orderLineId: 3, amount: 192_000, name: 'Két bia mới' }]);
  });

  it('khoảng ngày sai thì 400', async () => {
    const { reports } = setup();
    await rejects(reports.revenueByTaxGroup('2027-01-02', '2027-01-01'), BadRequestException);
  });
});

describe('InvoiceService.splitByItem, mergeSplit (UC-E03, BR-E07)', () => {
  const refs = (list: { id: number; version: number }[]) => list.map(({ id, version }) => ({ id, version }));
  // V1: lẩu 2 × 300.000 (dòng 1), bia 20 × 20.000 (dòng 2)
  const fiveBeers = [[], [{ orderLineId: 2, quantity: 5 }]];

  it('tách theo món: phần chưa gán vào hóa đơn đầu, tổng bằng số phải trả, thuế riêng theo dòng (BR-H06)', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const r = await invoices.split(cashier, SESSION, { invoices: refs(opened.invoices), parts: fiveBeers });
    expect(r.invoices.map((i) => [i.code, i.splitMode, i.amountDue])).toEqual([
      ['HD5N1', 'BY_ITEM', 900_000],
      ['HD5N2', 'BY_ITEM', 100_000],
    ]);
    expect(r.invoices.reduce((s, i) => s + i.amountDue, 0)).toBe(1_000_000);
    expect(db.audit.at(-1)).toMatchObject({ action: 'INVOICE_SPLIT', target: `session:${SESSION}` });

    // mỗi hóa đơn thanh toán riêng (UC-E02); phiên chỉ Đã thanh toán khi trả đủ cả hai (BR-E14)
    const second = await payments.record(cashier, 2, cash(r.invoices[1].version, 100_000));
    expect(second.invoice.taxLines?.map((t) => t.taxGroupId)).toEqual([BEER]);
    expect(db.markPaid).toBe(0);
    await payments.record(cashier, 1, cash(r.invoices[0].version, 900_000));
    expect(db.markPaid).toBe(1);
  });

  it('A3: hóa đơn có giao dịch thành công hoặc chờ xác nhận thì không tách, gộp được', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, transfer(opened.invoices[0].version, 1_000_000)); // Chờ xác nhận
    const now = await invoices.openForSession(cashier, SESSION);
    await rejects(invoices.split(cashier, SESSION, { invoices: refs(now.invoices), parts: fiveBeers }), ConflictException, 'INVOICE_HAS_PAYMENT');
    await payments.confirmTransfer(cashier, 1, 400_000); // Trả một phần: không còn hóa đơn Mở
    await rejects(invoices.split(cashier, SESSION, { invoices: [], parts: fiveBeers }), ConflictException, 'NOTHING_TO_SPLIT');
    expect(db.invoices).toHaveLength(1);
  });

  it('A3: gộp kèm hóa đơn đã thu thì 409 INVOICE_HAS_PAYMENT, không phải INVOICE_CHANGED', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const r = await invoices.split(cashier, SESSION, { invoices: refs(opened.invoices), parts: fiveBeers });
    await payments.record(cashier, 2, cash(r.invoices[1].version, 100_000)); // HĐ2 đã thu đủ
    const now = await invoices.openForSession(cashier, SESSION);
    // giao diện chỉ gửi hóa đơn còn Mở; gọi API kèm cả hóa đơn đã thu cũng báo cùng mã
    await rejects(invoices.mergeSplit(cashier, SESSION, refs(now.invoices)), ConflictException, 'INVOICE_HAS_PAYMENT');
    await rejects(invoices.mergeSplit(cashier, SESSION, refs(r.invoices)), ConflictException, 'INVOICE_HAS_PAYMENT');
    expect(db.invoices).toHaveLength(2);
  });

  it('giao dịch thất bại không chặn tách; hóa đơn có giao dịch đó được giữ lại khi gộp', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, transfer(opened.invoices[0].version, 1_000_000));
    await payments.markFailed(cashier, 1);
    let r = await invoices.openForSession(cashier, SESSION);
    r = await invoices.split(cashier, SESSION, { invoices: refs(r.invoices), parts: [[], [{ orderLineId: 1, quantity: 1 }], [{ orderLineId: 2, quantity: 20 }]] });
    expect(r.invoices.map((i) => i.amountDue)).toEqual([300_000, 300_000, 400_000]);
    r = await invoices.mergeSplit(cashier, SESSION, refs(r.invoices));
    expect(r.invoices.map((i) => [i.id, i.splitMode, i.amountDue])).toEqual([[1, 'NONE', 1_000_000]]);
    expect(db.invoices.map((i) => i.id)).toEqual([1]);
    expect(db.audit.at(-1)?.action).toBe('INVOICE_MERGED');
    // tách lại: số của hóa đơn đã xóa được dùng lại (hóa đơn đó chưa có giao dịch nào, không có khoản chuyển mang mã cũ)
    r = await invoices.split(cashier, SESSION, { invoices: refs(r.invoices), parts: fiveBeers });
    expect(r.invoices.map((i) => i.code)).toEqual(['HD5N1', 'HD5N2']);
  });

  it('BR-E12: phiên bản hóa đơn client gửi đã cũ thì 409, không đổi gì', async () => {
    const { db, invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const stale = refs(opened.invoices).map((i) => ({ ...i, version: i.version + 1 }));
    await rejects(invoices.split(cashier, SESSION, { invoices: stale, parts: fiveBeers }), ConflictException, 'INVOICE_CHANGED');
    await rejects(invoices.split(cashier, SESSION, { invoices: [], parts: fiveBeers }), ConflictException, 'INVOICE_CHANGED');
    expect(db.invoices).toHaveLength(1);
    expect(db.invoices[0].version).toBe(0);
  });

  it('dữ liệu tách sai thì 400 kèm mã; chưa tách thì không gộp được; phiên chưa Chờ thanh toán thì 409', async () => {
    const { db, invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const ids = refs(opened.invoices);
    await rejects(invoices.split(cashier, SESSION, { invoices: ids, parts: [[], [{ orderLineId: 2, quantity: 21 }]] }), BadRequestException, 'INVALID_SPLIT_QUANTITY');
    await rejects(invoices.mergeSplit(cashier, SESSION, ids), ConflictException, 'NOT_SPLIT');
    db.session.status = 'SERVING';
    await rejects(invoices.split(cashier, SESSION, { invoices: ids, parts: fiveBeers }), ConflictException, 'SESSION_NOT_AWAITING_PAYMENT');
  });

  it('BR-E05: món đổi sau khi tách thì lập lại: hóa đơn đầu nhận món mới, hóa đơn sau giữ phần của mình', async () => {
    const { db, invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await invoices.split(cashier, SESSION, { invoices: refs(opened.invoices), parts: fiveBeers });
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [...db.session.lines, line(3, 20, 20_000, 3)] };
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices.map((i) => [i.code, i.amountDue, i.stale])).toEqual([
      ['HD5N1', 960_000, false],
      ['HD5N2', 100_000, false],
    ]);
  });

  it('món của hóa đơn tách bị hủy hết: hóa đơn đó bị xóa khi lập lại', async () => {
    const { db, invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await invoices.split(cashier, SESSION, { invoices: refs(opened.invoices), parts: [[], [{ orderLineId: 1, quantity: 2 }]] });
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [line(1, 10, 300_000, 2, { qtyWaived: 2 }), line(2, 20, 20_000, 20)] };
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices.map((i) => [i.code, i.amountDue])).toEqual([['HD5N1', 400_000]]);
  });

  it('BR-E14: hóa đơn đầu hết món khi lập lại thì bị xóa, thu xong hóa đơn còn lại là phiên Đã thanh toán', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await invoices.split(cashier, SESSION, { invoices: refs(opened.invoices), parts: [[], [{ orderLineId: 1, quantity: 2 }]] });
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [line(1, 10, 300_000, 2), line(2, 20, 20_000, 20, { qtyWaived: 20 })] };
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices.map((i) => [i.code, i.amountDue])).toEqual([['HD5N2', 600_000]]);
    await payments.record(cashier, 2, cash(r.invoices[0].version, 600_000));
    expect(db.markPaid).toBe(1);
  });

  it('BR-E14: hóa đơn trống không xóa được vì có giao dịch thất bại cũng không giữ phiên ở Chờ thanh toán', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const split = await invoices.split(cashier, SESSION, { invoices: refs(opened.invoices), parts: [[], [{ orderLineId: 1, quantity: 2 }]] });
    const t = await payments.record(cashier, 1, transfer(split.invoices[0].version, 400_000));
    await payments.markFailed(cashier, t.payment.id);
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [line(1, 10, 300_000, 2), line(2, 20, 20_000, 20, { qtyWaived: 20 })] };
    const r = await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 2, cash(r.invoices.find((i) => i.id === 2)!.version, 600_000));
    expect(db.markPaid).toBe(1);
  });
});

describe('InvoiceService.split – chia đều / theo số tiền (UC-E03 A1, A2, BR-E07)', () => {
  const refs = (list: { id: number; version: number }[]) => list.map(({ id, version }) => ({ id, version }));

  it('V6: chia đều 1.000.000 cho 3 → 334.000 + 333.000 + 333.000; thuế hóa đơn đầu theo tỷ lệ nhóm 6:4 (BR-H06)', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const r = await invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(opened.invoices), count: 3 });
    expect(r.invoices.map((i) => [i.code, i.splitMode, i.subtotal, i.amountDue, i.lines])).toEqual([
      ['HD5N1', 'EQUAL', 334_000, 334_000, []],
      ['HD5N2', 'EQUAL', 333_000, 333_000, []],
      ['HD5N3', 'EQUAL', 333_000, 333_000, []],
    ]);
    expect(r.invoices.reduce((s, i) => s + i.amountDue, 0)).toBe(1_000_000);
    expect(db.audit.at(-1)).toMatchObject({ action: 'INVOICE_SPLIT' });

    const paid = await payments.record(cashier, 1, cash(r.invoices[0].version, 334_000));
    expect(paid.invoice.taxLines).toEqual([
      { taxGroupId: FOOD, rate: 8, taxableAmount: 200_400, taxAmount: 14_844, netAmount: 185_556 },
      { taxGroupId: BEER, rate: 10, taxableAmount: 133_600, taxAmount: 12_145, netAmount: 121_455 },
    ]);
    expect(db.markPaid).toBe(0); // còn hai hóa đơn chưa trả (BR-E14)
  });

  it('theo số tiền: hóa đơn cuối nhận phần còn lại, tổng bằng số phải trả; dữ liệu sai thì 400', async () => {
    const { invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await rejects(
      invoices.split(cashier, SESSION, { mode: 'BY_AMOUNT', invoices: refs(opened.invoices), amounts: [1_000_000] }),
      BadRequestException, 'INVALID_SPLIT_AMOUNT',
    );
    const r = await invoices.split(cashier, SESSION, { mode: 'BY_AMOUNT', invoices: refs(opened.invoices), amounts: [300_000, 200_000] });
    expect(r.invoices.map((i) => [i.splitMode, i.amountDue])).toEqual([
      ['BY_AMOUNT', 300_000],
      ['BY_AMOUNT', 200_000],
      ['BY_AMOUNT', 500_000],
    ]);
    expect(r.invoices.reduce((s, i) => s + i.amountDue, 0)).toBe(1_000_000);

    // dữ liệu sai: chưa đổi gì
    const s2 = setup();
    const open2 = await s2.invoices.openForSession(cashier, SESSION);
    await rejects(s2.invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(open2.invoices), count: 1 }), BadRequestException, 'SPLIT_TOO_FEW');
    await rejects(s2.invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(open2.invoices), count: 2001 }), BadRequestException, 'INVALID_SPLIT_AMOUNT'); // mỗi hóa đơn 0đ
    await rejects(s2.invoices.split(cashier, SESSION, { mode: 'BY_AMOUNT', invoices: refs(open2.invoices), amounts: [] }), BadRequestException, 'INVALID_SPLIT_AMOUNT');
    await rejects(s2.invoices.split(cashier, SESSION, { mode: 'BY_AMOUNT', invoices: refs(open2.invoices), amounts: [0] }), BadRequestException, 'INVALID_SPLIT_AMOUNT');
    expect(s2.db.invoices.map((i) => [i.splitMode, i.version])).toEqual([['NONE', 0]]);
  });

  it('BR-E09: mở lại sau khi thu đủ một phần chia, báo phần đã trả riêng với các hóa đơn còn lại', async () => {
    const { invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const split = await invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(opened.invoices), count: 2 });
    const first = split.invoices[0];
    await payments.record(cashier, first.id, cash(first.version, 500_000));
    const reopened = await invoices.openForSession(cashier, SESSION);
    expect(reopened.settledTotal).toBe(500_000);
    expect(reopened.invoices.map((i) => i.remaining)).toEqual([500_000]);
  });

  it('món gọi thêm sau khi chia: hóa đơn đã chia giữ số đã chốt, món mới vào hóa đơn mới (BR-E05, BR-E07)', async () => {
    const { db, invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(opened.invoices), count: 2 });
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [...db.session.lines, line(3, 20, 20_000, 3)] };
    const r = await invoices.openForSession(cashier, SESSION);
    expect(r.invoices.map((i) => [i.id, i.splitMode, i.amountDue, i.stale])).toEqual([
      [1, 'EQUAL', 500_000, false],
      [2, 'EQUAL', 500_000, false],
      [3, 'NONE', 60_000, false],
    ]);
    const preview = r.invoices.flatMap((i) => i.splitPool ?? i.lines);
    expect(preview.map((l) => l.amount)).toEqual([600_000, 400_000, 60_000]);
    expect(db.invoices[0].lines.map((l) => l.orderLineId)).toEqual([1, 2]); // không lập lại dòng của hóa đơn chia
  });

  it('BR-E07: hủy món sau khi chia trả 409 kèm dòng hiện tại để tách lại', async () => {
    const { db, invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const split = await invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(opened.invoices), count: 2 });
    db.session.lines[0].qtyServed = 0;
    db.session.lineVersion++;
    await expect(invoices.openForSession(cashier, SESSION)).rejects.toMatchObject({
      status: 409,
      response: { code: 'SPLIT_TOTAL_DECREASED', invoices: [{ splitPool: [{ amount: 400_000 }] }, {}] },
    });
    const retry = await invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(split.invoices), count: 2 });
    expect(retry.invoices.map((i) => i.amountDue)).toEqual([200_000, 200_000]);
  });

  it.each([100_000, 334_000])('BR-E07, BR-E08: đã thu %i trên phần chia thì không gộp hay tách lại', async (amount) => {
    const { invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const split = await invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(opened.invoices), count: 3 });
    await payments.record(cashier, 1, cash(split.invoices[0].version, amount));
    const current = await invoices.openForSession(cashier, SESSION);
    const open = current.invoices.filter((i) => i.status === 'OPEN');
    expect(open[0].splitLocked).toBe(true);
    await rejects(invoices.mergeSplit(cashier, SESSION, refs(open)), ConflictException, 'INVOICE_HAS_PAYMENT');
    await rejects(invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(open), count: 2 }), ConflictException, 'INVOICE_HAS_PAYMENT');
  });

  it('BR-E07: miễn món sau khi chia, dù gọi thêm, chặn mở lại và xác nhận chuyển khoản', async () => {
    const { db, invoices, payments } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const split = await invoices.split(cashier, SESSION, { mode: 'BY_AMOUNT', invoices: refs(opened.invoices), amounts: [500_000] });
    await payments.record(cashier, 1, transfer(split.invoices[0].version, 500_000));
    db.session.lines[0].qtyWaived = 1;
    db.session.lines.push(line(3, 10, 400_000, 1));
    db.session.lineVersion++;
    await rejects(invoices.openForSession(cashier, SESSION), ConflictException, 'SPLIT_TOTAL_DECREASED');
    await rejects(payments.confirmTransfer(cashier, 1, 500_000), ConflictException, 'SPLIT_TOTAL_DECREASED');
    expect(db.payments[0].status).toBe('PENDING');
    expect(db.invoices[0].basedOnLineVersion).toBe(1);
  });

  it('gộp lại hóa đơn chia đều về một hóa đơn thường (A4, BR-E07)', async () => {
    const { db, invoices } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const r = await invoices.split(cashier, SESSION, { mode: 'EQUAL', invoices: refs(opened.invoices), count: 3 });
    expect(r.invoices).toHaveLength(3);
    const merged = await invoices.mergeSplit(cashier, SESSION, refs(r.invoices));
    expect(merged.invoices.map((i) => [i.id, i.splitMode, i.amountDue, i.lines.length])).toEqual([
      [1, 'NONE', 1_000_000, 2],
    ]);
    expect(db.audit.at(-1)?.action).toBe('INVOICE_MERGED');
  });
});

describe('DiscountService (UC-E04, BR-E13)', () => {
  const supervisor: AuthUser = { id: 9, username: 'quanca01', fullName: 'Quản ca', role: 'QUAN_CA' };

  it('BR-E08, BR-E13: áp P05 trên tổng tiền hàng và bỏ giảm khi đã trả một phần', async () => {
    const { db, invoices, payments, discounts } = setup();
    await invoices.openForSession(cashier, SESSION);
    const { invoice } = await payments.record(cashier, 1, cash(0, 900_000));
    db.session.lineVersion++;
    db.pendingReturns = true;
    const applied = await discounts.apply(cashier, 1, { invoiceVersion: invoice.version, mode: 'PERCENT', value: 5, reason: 'Khách quen' });
    expect(applied).toMatchObject({ status: 'PARTIALLY_PAID', discountAmount: 50_000, remaining: 50_000 });
    const removed = await discounts.remove(cashier, 1, { invoiceVersion: applied.version });
    expect(removed).toMatchObject({ status: 'PARTIALLY_PAID', discountAmount: 0, remaining: 100_000 });
    expect(db.audit.at(-1)).toMatchObject({
      before: { amountDue: 950_000, remaining: 50_000 }, after: { amountDue: 1_000_000, remaining: 100_000 },
    });
  });

  it('BR-E11: chặn áp và bỏ giảm giá khi đã trả một phần và còn chuyển khoản chờ', async () => {
    const { invoices, payments, discounts } = setup();
    await invoices.openForSession(cashier, SESSION);
    const input = { invoiceVersion: 0, mode: 'AMOUNT' as const, value: 10_000, reason: 'Bù món chậm' };
    const applied = await discounts.apply(cashier, 1, input);
    const partial = await payments.record(cashier, 1, cash(applied.version, 900_000));
    const { invoice } = await payments.record(cashier, 1, transfer(partial.invoice.version, 90_000));
    await rejects(discounts.apply(cashier, 1, { ...input, invoiceVersion: invoice.version }), ConflictException, 'INVOICE_HAS_PAYMENT');
    await rejects(discounts.remove(cashier, 1, { invoiceVersion: invoice.version }), ConflictException, 'INVOICE_HAS_PAYMENT');
  });

  it.each([0, 960_000])('BR-E08, BR-H02, BR-E14: đã thu %i, giảm quá phần còn lại báo 400, giảm vừa đủ chốt hóa đơn và phiên', async (paid) => {
    const { db, invoices, payments, discounts } = setup();
    await invoices.openForSession(cashier, SESSION);
    if (paid) await payments.record(cashier, 1, cash(0, paid));
    const input = { invoiceVersion: db.invoices[0].version, mode: 'AMOUNT' as const, value: 1_000_000 - paid, reason: 'Bù món chậm' };
    await rejects(discounts.apply(cashier, 1, { ...input, value: input.value + 1 }), BadRequestException, 'INVALID_DISCOUNT');
    db.now = new Date(2026, 11, 8, 21, 0);
    const result = await discounts.apply(paid ? cashier : supervisor, 1, input);
    expect(result).toMatchObject({ status: 'PAID', amountDue: paid, remaining: 0, issuedAt: db.now });
    expect(result.taxLines).not.toBeNull();
    expect(db.session.status).toBe('PAID');
    expect(db.markPaid).toBe(1);
  });

  it('trong P05 (≤ 5% và ≤ 50.000): thu ngân tự áp; số phải trả và thuế lấy trên thành tiền sau giảm (BR-H03, BR-H05)', async () => {
    const { db, invoices, payments, discounts } = setup();
    expect(await discounts.limit()).toEqual({ maxPercent: 5, maxAmount: 50_000 });
    await invoices.openForSession(cashier, SESSION);
    const v = await discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'PERCENT', value: 5, reason: 'Khách quen' });
    expect(v).toMatchObject({ discountAmount: 50_000, discountReason: 'Khách quen', amountDue: 950_000 });
    expect(db.invoices[0].discountApprovedById).toBeNull();
    expect(db.audit.at(-1)).toMatchObject({ action: 'INVOICE_DISCOUNTED', reason: 'Khách quen' });

    const paid = await payments.record(cashier, 1, cash(v.version, 950_000));
    const [food, beer] = paid.invoice.taxLines!;
    expect(food).toMatchObject({ taxableAmount: 570_000, taxAmount: 42_222 });
    expect(beer).toMatchObject({ taxableAmount: 380_000, taxAmount: 34_545 });
    expect(paid.invoice.status).toBe('PAID');
  });

  it('A1, BR-G04: vượt P05 theo phần trăm hoặc theo số tiền cần quản ca duyệt PIN trong cùng yêu cầu', async () => {
    const { db, invoices, discounts } = setup();
    await invoices.openForSession(cashier, SESSION);
    const over = { invoiceVersion: 0, mode: 'PERCENT' as const, value: 6, reason: 'Đoàn đông' };
    await rejects(discounts.apply(cashier, 1, over), ConflictException, 'DISCOUNT_APPROVAL_REQUIRED');
    await rejects(discounts.apply(cashier, 1, { ...over, supervisorId: 9, pin: '0000' }), UnauthorizedException);
    expect(db.invoices[0].discountAmount).toBe(0);

    const v = await discounts.apply(cashier, 1, { ...over, supervisorId: 9, pin: '1234' });
    expect(v).toMatchObject({ discountAmount: 60_000, amountDue: 940_000 });
    expect(db.invoices[0].discountApprovedById).toBe(9);
    expect(db.audit.at(-1)).toMatchObject({ action: 'INVOICE_DISCOUNTED', approverId: 9, reason: 'Đoàn đông' });

    // vượt riêng điều kiện số tiền: 4% của 2.000.000 = 80.000 > 50.000
    const big = setup();
    big.db.session.lines = [line(1, 10, 2_000_000, 1)];
    await big.invoices.openForSession(cashier, SESSION);
    await rejects(big.discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'PERCENT', value: 4, reason: 'x' }), ConflictException, 'DISCOUNT_APPROVAL_REQUIRED');
    // vượt riêng điều kiện phần trăm: 6% của 400.000 = 24.000 ≤ 50.000
    const small = setup();
    small.db.session.lines = [line(1, 10, 400_000, 1)];
    await small.invoices.openForSession(cashier, SESSION);
    await rejects(small.discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'PERCENT', value: 6, reason: 'x' }), ConflictException, 'DISCOUNT_APPROVAL_REQUIRED');
    // quản ca tự thao tác thì không cần PIN
    const bySupervisor = await small.discounts.apply(supervisor, 1, { invoiceVersion: 0, mode: 'PERCENT', value: 6, reason: 'x' });
    expect(bySupervisor).toMatchObject({ discountAmount: 24_000, amountDue: 376_000 });
    expect(small.db.invoices[0].discountApprovedById).toBe(9);
  });

  it('P05: đúng 5% của tổng không tròn nghìn vẫn trong mức thu ngân tự áp (làm tròn xuống)', async () => {
    const odd = setup();
    odd.db.session.lines = [line(1, 10, 10_010, 1)];
    await odd.invoices.openForSession(cashier, SESSION);
    const v = await odd.discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'PERCENT', value: 5, reason: 'x' });
    expect(v).toMatchObject({ discountAmount: 500, amountDue: 9_510 });
    expect(odd.db.invoices[0].discountApprovedById).toBeNull();
  });

  it('A2, A3: thiếu lý do; số giảm ≤ 0 hoặc vượt số phải trả thì 400, chưa ghi gì', async () => {
    const { db, invoices, discounts } = setup();
    await invoices.openForSession(cashier, SESSION);
    await rejects(discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'AMOUNT', value: 10_000, reason: '   ' }), BadRequestException, 'DISCOUNT_REASON_REQUIRED');
    await rejects(discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'AMOUNT', value: -1, reason: 'x' }), BadRequestException, 'INVALID_DISCOUNT');
    await rejects(discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'AMOUNT', value: 1_000_001, reason: 'x' }), BadRequestException, 'INVALID_DISCOUNT');
    expect(db.invoices[0].discountAmount).toBe(0);
  });

  it('A4, BR-E11, BR-E15: bỏ giảm giá; hóa đơn có chuyển khoản chờ xác nhận hoặc đã thanh toán thì không giảm được', async () => {
    const { db, invoices, payments, discounts } = setup();
    await invoices.openForSession(cashier, SESSION);
    const applied = await discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'AMOUNT', value: 40_000, reason: 'Bù món chậm' });
    const removed = await discounts.remove(cashier, 1, { invoiceVersion: applied.version });
    expect(removed).toMatchObject({ discountAmount: 0, discountReason: null, amountDue: 1_000_000 });
    expect(db.audit.map((a) => a.action)).toEqual(['INVOICE_OPENED', 'INVOICE_DISCOUNTED', 'INVOICE_DISCOUNT_REMOVED']);
    await rejects(discounts.remove(cashier, 1, { invoiceVersion: removed.version }), ConflictException, 'NO_DISCOUNT');

    await payments.record(cashier, 1, transfer(removed.version, 1_000_000)); // Chờ xác nhận
    await rejects(discounts.apply(cashier, 1, { invoiceVersion: db.invoices[0].version, mode: 'AMOUNT', value: 10_000, reason: 'x' }), ConflictException, 'INVOICE_HAS_PAYMENT');
    await payments.confirmTransfer(cashier, 1, 1_000_000); // Đã thu
    await rejects(discounts.apply(cashier, 1, { invoiceVersion: db.invoices[0].version, mode: 'AMOUNT', value: 10_000, reason: 'x' }), ConflictException, 'INVOICE_HAS_PAYMENT');
    expect(db.invoices[0].discountAmount).toBe(0);
  });

  it('hóa đơn chia đều: giảm giá trên số đã chốt, thuế phân bổ theo tỷ lệ (BR-E07, BR-H06)', async () => {
    const { invoices, payments, discounts } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    const split = await invoices.split(cashier, SESSION, {
      mode: 'EQUAL', invoices: opened.invoices.map(({ id, version }) => ({ id, version })), count: 2,
    });
    const v = await discounts.apply(cashier, 2, { invoiceVersion: split.invoices[1].version, mode: 'AMOUNT', value: 10_000, reason: 'Khách chờ lâu' });
    expect(v).toMatchObject({ discountAmount: 10_000, amountDue: 490_000 });
    expect((await invoices.view(1)).amountDue).toBe(500_000);
    const paid = await payments.record(cashier, 2, cash(v.version, 490_000));
    expect(paid.invoice.taxLines!.map((t) => t.taxableAmount)).toEqual([294_000, 196_000]);
  });

  it('BR-E12, BR-E05: bản hóa đơn hoặc dòng món đã đổi thì 409, không giảm giá', async () => {
    const { db, invoices, discounts } = setup();
    await invoices.openForSession(cashier, SESSION);
    await rejects(discounts.apply(cashier, 1, { invoiceVersion: 1, mode: 'AMOUNT', value: 10_000, reason: 'x' }), ConflictException, 'INVOICE_CHANGED');
    db.session.lineVersion = 2;
    await rejects(discounts.apply(cashier, 1, { invoiceVersion: 0, mode: 'AMOUNT', value: 10_000, reason: 'x' }), ConflictException, 'LINES_CHANGED');
    expect(db.invoices[0].discountAmount).toBe(0);
  });
});

describe('WriteOffService.writeOff (UC-F04 A3, UC-E02 A9, BR-E16)', () => {
  const refs = (list: { id: number; version: number }[]) => list.map(({ id, version }) => ({ id, version }));
  const fiveBeers = [[], [{ orderLineId: 2, quantity: 5 }]];
  const approve = (expectedAmount: number, pin = '1234') => ({ supervisorId: 9, pin, reason: 'Khách bỏ về', expectedAmount });

  it('khách bỏ về sau khi trả một phần: hóa đơn sang Thất thu, phiên đóng với số còn phải trả, nhật ký ghi người duyệt (BR-G04)', async () => {
    const { db, invoices, payments, writeOffs } = setup();
    await invoices.openForSession(cashier, SESSION);
    const r1 = await payments.record(cashier, 1, cash(0, 300_000));
    const r = await writeOffs.writeOff(cashier, SESSION, approve(700_000));
    expect(r).toMatchObject({ sessionId: SESSION, writtenOffAmount: 700_000, tableIds: [1] });
    expect(r.invoices).toEqual([{ id: 1, code: 'HD5N1', amountDue: 1_000_000, paid: 300_000, writtenOff: 700_000 }]);
    expect(db.invoices[0]).toMatchObject({ status: 'WRITTEN_OFF', issuedAt: null });
    expect(db.closedWrittenOff).toEqual({ sessionId: SESSION, amount: 700_000 });
    expect(db.audit.at(-1)).toMatchObject({ action: 'SESSION_WRITTEN_OFF', actorId: cashier.id, approverId: 9, reason: 'Khách bỏ về' });
    // Thất thu là trạng thái cuối: không nhận giao dịch mới (BR-E16).
    await rejects(payments.record(cashier, 1, cash(r1.invoice.version + 1, 700_000)), ConflictException, 'INVOICE_WRITTEN_OFF');
  });

  it('phiên Đang phục vụ chưa lập hóa đơn: lập hóa đơn cho phần chưa trả rồi chuyển Thất thu', async () => {
    const { db, writeOffs } = setup();
    db.session.status = 'SERVING';
    const r = await writeOffs.writeOff(cashier, SESSION, approve(1_000_000));
    expect(r.writtenOffAmount).toBe(1_000_000);
    expect(db.invoices.map((i) => [i.code, i.status])).toEqual([['HD5N1', 'WRITTEN_OFF']]);
    expect(db.audit.map((a) => a.action)).toEqual(['INVOICE_OPENED', 'SESSION_WRITTEN_OFF']);
  });

  it('hóa đơn tách: hóa đơn đã thanh toán giữ nguyên, chỉ hóa đơn chưa trả sang Thất thu', async () => {
    const { db, invoices, payments, writeOffs } = setup();
    const opened = await invoices.openForSession(cashier, SESSION);
    await invoices.split(cashier, SESSION, { invoices: refs(opened.invoices), parts: fiveBeers });
    const beers = db.invoices.find((i) => i.id === 2)!;
    await payments.record(cashier, 2, cash(beers.version, 100_000));
    const r = await writeOffs.writeOff(cashier, SESSION, approve(900_000));
    expect(r.invoices.map((i) => i.code)).toEqual(['HD5N1']);
    expect(db.invoices.map((i) => [i.code, i.status])).toEqual([['HD5N1', 'WRITTEN_OFF'], ['HD5N2', 'PAID']]);
  });

  it('dòng món đổi sau khi lập hóa đơn: lập lại theo dòng mới trước khi tính thất thu (BR-E05)', async () => {
    const { db, invoices, writeOffs } = setup();
    await invoices.openForSession(cashier, SESSION);
    db.session = { status: 'AWAITING_PAYMENT', lineVersion: 2, lines: [line(1, 10, 300_000, 2, { qtyWaived: 1 }), line(2, 20, 20_000, 20)] };
    const r = await writeOffs.writeOff(cashier, SESSION, approve(700_000));
    expect(r.writtenOffAmount).toBe(700_000);
  });

  it('số quản ca duyệt khác số tính lại thì 409, không đổi gì (BR-E12)', async () => {
    const { db, invoices, writeOffs } = setup();
    await invoices.openForSession(cashier, SESSION);
    await rejects(writeOffs.writeOff(cashier, SESSION, approve(900_000)), ConflictException, 'WRITE_OFF_AMOUNT_CHANGED');
    await expect(writeOffs.writeOff(cashier, SESSION, approve(900_000))).rejects.toMatchObject({ response: { amount: 1_000_000 } });
    expect(db.invoices[0].status).toBe('OPEN');
    expect(db.closedWrittenOff).toBeNull();
    expect(db.session.status).toBe('AWAITING_PAYMENT');
  });

  it('còn chuyển khoản Chờ xác nhận thì 409 TRANSFER_PENDING (BR-E11)', async () => {
    const { db, invoices, payments, writeOffs } = setup();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, transfer(0, 400_000));
    await rejects(writeOffs.writeOff(cashier, SESSION, approve(1_000_000)), ConflictException, 'TRANSFER_PENDING');
    expect(db.closedWrittenOff).toBeNull();
  });

  it('sai PIN thì 401, không ghi gì; còn món chưa phục vụ, phiên đã thanh toán, không còn phải trả thì 409', async () => {
    const { db, invoices, payments, writeOffs } = setup();
    await rejects(writeOffs.writeOff(cashier, SESSION, approve(1_000_000, '0000')), UnauthorizedException);
    expect(db.audit).toEqual([]);

    db.unserved = [{ orderLineId: 2, item: 'Bia chai', qty: 2, status: 'IN_PROGRESS' } as UnservedLine];
    await rejects(writeOffs.writeOff(cashier, SESSION, approve(1_000_000)), ConflictException, 'UNSERVED_LINES');
    db.unserved = [];

    db.session.lines = [line(1, 10, 300_000, 2, { qtyWaived: 2 })];
    await rejects(writeOffs.writeOff(cashier, SESSION, approve(1)), ConflictException, 'NOTHING_TO_WRITE_OFF');

    db.session.lines = v1Lines();
    await invoices.openForSession(cashier, SESSION);
    await payments.record(cashier, 1, cash(0, 1_000_000));
    await rejects(writeOffs.writeOff(cashier, SESSION, approve(1_000_000)), ConflictException, 'SESSION_NOT_WRITABLE_OFF');
  });

  it('BR-F01: người báo chưa nhận ca thì 403', async () => {
    const { db, writeOffs } = setup();
    db.shiftOpen = false;
    await rejects(writeOffs.writeOff(cashier, SESSION, approve(1_000_000)), ForbiddenException);
  });
});
