import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { BillingCalculator } from './billing-calculator.js';
import { InvoiceRepository } from './invoice.repository.js';
import { InvoiceService } from './invoice.service.js';
import { PaymentController } from './payment.controller.js';
import { PaymentPolicy } from './payment.policy.js';
import { PaymentRepository } from './payment.repository.js';
import { PaymentService } from './payment.service.js';
import {
  LogRoleNotifier,
  PendingSaleUnitCatalog,
  PendingSessionBilling,
  ROLE_NOTIFIER,
  SALE_UNIT_CATALOG,
  SESSION_BILLING,
} from './ports.js';
import { ReportController } from './report.controller.js';
import { RevenueReportService } from './revenue-report.service.js';
import { TaxRateController } from './tax-rate.controller.js';
import { TaxRateRepository } from './tax-rate.repository.js';
import { TaxRateService } from './tax-rate.service.js';

// Thanh toán: tạm tính, hóa đơn (khóa lạc quan BR-E12), giao dịch, thuế suất (UC-E01–E05, H01). TV4.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// CurrentShift (BR-F01) inject thẳng từ ShiftModule toàn cục (#64), không import ShiftModule.
@Module({
  imports: [AuditModule],
  controllers: [TaxRateController, ReportController, PaymentController],
  providers: [
    BillingCalculator,
    PaymentPolicy,
    TaxRateRepository,
    TaxRateService,
    InvoiceRepository,
    PaymentRepository,
    InvoiceService,
    PaymentService,
    RevenueReportService,
    // Chờ ghép (mục 6.2, mục 9 điểm 3). Khi có service thật thì import module đó và đổi thành
    // { provide: SESSION_BILLING, useExisting: SessionService }, { provide: SALE_UNIT_CATALOG, useExisting: CatalogService },
    // { provide: ROLE_NOTIFIER, useExisting: RealtimeGateway }.
    { provide: SESSION_BILLING, useClass: PendingSessionBilling },
    { provide: SALE_UNIT_CATALOG, useClass: PendingSaleUnitCatalog },
    { provide: ROLE_NOTIFIER, useClass: LogRoleNotifier },
  ],
  exports: [InvoiceService, PaymentService], // shift đọc hóa đơn chưa trả khi bàn giao (UC-F02), sổ thu của ca (UC-F03)
})
export class PaymentModule {}
