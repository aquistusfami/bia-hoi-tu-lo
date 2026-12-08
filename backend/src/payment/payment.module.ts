import { Module } from '@nestjs/common';
import { BillingCalculator } from './billing-calculator.js';

// Thanh toán: tạm tính, hóa đơn (khóa lạc quan BR-E12), giao dịch, thuế suất (UC-E01–E05, H01). TV4.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  providers: [BillingCalculator],
})
export class PaymentModule {}
