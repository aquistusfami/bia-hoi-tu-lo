import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { SessionModule } from '../session/session.module.js';
import { ReturnRequestService } from '../session/return-request.service.js';
import { SessionService } from '../session/session.service.js';
import { BilledLineModule } from './billed-line.module.js';
import { BillingCalculator } from './billing-calculator.js';
import { CheckoutService } from './checkout.service.js';
import { DiscountService } from './discount.service.js';
import { InvoiceMergeService } from './invoice-merge.service.js';
import { InvoiceRepository } from './invoice.repository.js';
import { InvoiceService } from './invoice.service.js';
import { OverdueTransferJob } from './overdue-transfer.job.js';
import { PaymentController } from './payment.controller.js';
import { PaymentPolicy } from './payment.policy.js';
import { PaymentRepository } from './payment.repository.js';
import { PaymentService } from './payment.service.js';
import {
  PENDING_RETURNS,
  RealtimeRoleNotifier,
  ROLE_NOTIFIER,
  SALE_UNIT_CATALOG,
  SESSION_BILLING,
} from './ports.js';
import { ReportController } from './report.controller.js';
import { RevenueReportService } from './revenue-report.service.js';
import { TaxRateController } from './tax-rate.controller.js';
import { TaxRateRepository } from './tax-rate.repository.js';
import { TaxRateService } from './tax-rate.service.js';
import { WriteOffService } from './write-off.service.js';

// Thanh toán: tạm tính, hóa đơn (khóa lạc quan BR-E12), giao dịch, thuế suất (UC-E01–E05, H01). TV4.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// CurrentShift (BR-F01) inject thẳng từ ShiftModule toàn cục (#64), không import ShiftModule.
@Module({
  imports: [AuditModule, AuthModule, BilledLineModule, CatalogModule, SessionModule],
  controllers: [TaxRateController, ReportController, PaymentController],
  providers: [
    BillingCalculator,
    CheckoutService,
    PaymentPolicy,
    TaxRateRepository,
    TaxRateService,
    InvoiceRepository,
    InvoiceMergeService,
    PaymentRepository,
    InvoiceService,
    PaymentService,
    OverdueTransferJob,
    RevenueReportService,
    WriteOffService, // UC-F04 A3, BR-E16
    DiscountService, // UC-E04, BR-E13
    { provide: SESSION_BILLING, useExisting: SessionService },
    { provide: PENDING_RETURNS, useExisting: ReturnRequestService }, // UC-E01 A5
    { provide: SALE_UNIT_CATALOG, useExisting: CatalogService },
    { provide: ROLE_NOTIFIER, useClass: RealtimeRoleNotifier },
  ],
  exports: [InvoiceService, InvoiceMergeService, PaymentService], // shift đọc hóa đơn chưa trả khi bàn giao (UC-F02), sổ thu của ca (UC-F03)
})
export class PaymentModule { }
