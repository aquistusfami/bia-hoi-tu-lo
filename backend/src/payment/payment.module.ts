import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { BillingCalculator } from './billing-calculator.js';
import { PaymentPolicy } from './payment.policy.js';
import { TaxRateController } from './tax-rate.controller.js';
import { TaxRateRepository } from './tax-rate.repository.js';
import { TaxRateService } from './tax-rate.service.js';

// Thanh toán: tạm tính, hóa đơn (khóa lạc quan BR-E12), giao dịch, thuế suất (UC-E01–E05, H01). TV4.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  imports: [AuditModule],
  controllers: [TaxRateController],
  providers: [
    BillingCalculator,
    PaymentPolicy,
    TaxRateRepository,
    TaxRateService,
  ],
})
export class PaymentModule {}
