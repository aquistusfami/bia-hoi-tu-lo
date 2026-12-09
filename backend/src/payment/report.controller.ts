import { Controller, Get, Query, Res, UseFilters } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import type { Response } from 'express';
import { z } from 'zod';
import { BillingErrorFilter } from './billing-error.filter.js';
import { PaymentPolicy } from './payment.policy.js';
import { revenueCsv } from './revenue-report.js';
import { RevenueReportService } from './revenue-report.service.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD');
const querySchema = z.object({
  from: isoDate,
  to: isoDate,
  format: z.enum(['json', 'csv']).default('json'),
});

// UC-H01 A4: doanh thu theo nhóm thuế (BR-H14). Chỉ quản ca (BR-H13, BR-G01).
@Controller('reports')
@UseFilters(BillingErrorFilter)
export class ReportController {
  constructor(private readonly reports: RevenueReportService) {}

  @Get('revenue-by-tax')
  @Can(PaymentPolicy, 'manageTax')
  async revenueByTax(
    @Query({ schema: querySchema }) q: z.infer<typeof querySchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const report = await this.reports.revenueByTaxGroup(q.from, q.to);
    if (q.format === 'json') return report;
    // A4 bước 3: xuất CSV cho kế toán. Tên nhóm thuế thuộc catalog (TV3), tạm ghi theo mã nhóm.
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="doanh-thu-theo-nhom-thue_${q.from}_${q.to}.csv"`,
    );
    return revenueCsv(report);
  }
}
