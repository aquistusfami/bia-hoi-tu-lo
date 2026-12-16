import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { PaymentModule } from '../payment/payment.module.js';
import { SessionModule } from '../session/session.module.js';
import { SessionMergeController } from './session-merge.controller.js';
import { SessionMergeService } from './session-merge.service.js';

// Ghép bàn, gộp phiên (UC-D02): điều phối session (bàn, order) và payment (hóa đơn, khoản đã trả).
// Session không import payment (payment đã import session), nên phần giao nhau đặt ở module này.
@Module({
  imports: [AuditModule, SessionModule, PaymentModule],
  controllers: [SessionMergeController],
  providers: [SessionMergeService],
})
export class SessionMergeModule {}
