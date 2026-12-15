import { Global, Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CurrentShift } from '../common/current-shift.js';
import { PaymentModule } from '../payment/payment.module.js';
import { SessionModule } from '../session/session.module.js';
import { CurrentShiftProvider } from './current-shift.provider.js';
import { CashClosingService } from './cash-closing.service.js';
import { HandoverService } from './handover.service.js';
import { HandoverController, ShiftController } from './shift.controller.js';
import { ShiftPolicy } from './shift.policy.js';
import { ShiftRepository } from './shift.repository.js';
import { ShiftService } from './shift.service.js';

// Ca & đối soát: ca, khu vực nhận, bàn giao, chốt ca (UC-F01–F03). TV1.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// Global chỉ để cung cấp CurrentShift (BR-F01): module khác inject CurrentShift từ common, không import ShiftModule.
@Global()
@Module({
  imports: [AuditModule, AuthModule, CatalogModule, SessionModule, PaymentModule],
  controllers: [ShiftController, HandoverController],
  providers: [ShiftRepository, ShiftService, HandoverService, CashClosingService, ShiftPolicy, { provide: CurrentShift, useClass: CurrentShiftProvider }],
  exports: [CurrentShift],
})
export class ShiftModule {}
