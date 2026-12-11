import { Global, Module } from '@nestjs/common';
import { BilledLineGuard } from '../common/billed-line.guard.js';
import { InvoiceBilledLineGuard } from './invoice-billed-line.guard.js';
import { InvoiceRepository } from './invoice.repository.js';

// BR-E08: cung cấp BilledLineGuard toàn cục, cùng cách CurrentShift (BR-F01). PaymentModule đã import SessionModule,
// nên SessionModule không import PaymentModule; CancelRequestService (UC-C02) inject BilledLineGuard từ đây.
@Global()
@Module({
  providers: [InvoiceRepository, { provide: BilledLineGuard, useClass: InvoiceBilledLineGuard }],
  exports: [BilledLineGuard],
})
export class BilledLineModule {}
