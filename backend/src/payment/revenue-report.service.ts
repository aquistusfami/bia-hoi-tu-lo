import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { BillingCalculator } from './billing-calculator.js';
import { InvoiceRepository, type InvoiceWithLines } from './invoice.repository.js';
import { groupsOf, InvoiceService, type Priced } from './invoice.service.js';
import { type BillingSnapshot, SESSION_BILLING, type SessionBilling } from './ports.js';
import {
  aggregateRevenue,
  dayRange,
  type InvoiceTax,
  ReportRangeError,
  type RevenueReport,
} from './revenue-report.js';
import { TaxRateService } from './tax-rate.service.js';
import type { IsoDate } from './tax-schedule.js';

// UC-H01 A4, BR-H14: doanh thu theo nhóm thuế và thuế suất của hóa đơn Đã thanh toán trong khoảng ngày.
// Không có bảng thuế riêng (mục 9 điểm 1): thuế mỗi hóa đơn tính lại từ dòng hóa đơn + issuedAt + tax_rate,
// giống lúc in hóa đơn. Tách khỏi TaxRateService (class_design_payment.puml) để tránh vòng
// TaxRateService ↔ InvoiceService (InvoiceService cần thuế suất cho tạm tính).
@Injectable()
export class RevenueReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoices: InvoiceRepository,
    private readonly invoiceService: InvoiceService,
    private readonly taxRates: TaxRateService,
    private readonly calc: BillingCalculator,
    @Inject(SESSION_BILLING) private readonly session: SessionBilling,
  ) {}

  async revenueByTaxGroup(from: IsoDate, to: IsoDate): Promise<RevenueReport> {
    let range;
    try {
      range = dayRange(from, to);
    } catch (e) {
      if (e instanceof ReportRangeError) throw new BadRequestException(e.message);
      throw e;
    }
    const paid = await this.invoices.findPaidIssuedBetween(range.start, range.end);

    // Dòng món thuộc module session: đọc mỗi phiên một lần qua SessionBilling.
    const bySession = new Map<number, InvoiceWithLines[]>();
    for (const inv of paid)
      bySession.set(inv.sessionId, [...(bySession.get(inv.sessionId) ?? []), inv]);

    const taxes: InvoiceTax[] = [];
    for (const [sessionId, list] of bySession) {
      const snap: BillingSnapshot = await this.prisma.$transaction((tx) =>
        this.session.getForBilling(sessionId, tx),
      );
      const priced: Priced = await this.invoiceService.price(snap);
      for (const inv of list) {
        const { billed } = this.invoiceService.amountDue(inv, snap, priced);
        const rates = await this.taxRates.effectiveRates(groupsOf(billed), inv.issuedAt!);
        taxes.push({
          invoiceId: inv.id,
          taxLines: this.calc.taxByGroup(billed, inv.discountAmount, rates),
        });
      }
    }
    return aggregateRevenue(from, to, taxes);
  }
}
