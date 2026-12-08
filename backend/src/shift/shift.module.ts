import { Global, Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CurrentShift } from '../common/current-shift.js';
import { SessionModule } from '../session/session.module.js';
import { CurrentShiftProvider } from './current-shift.provider.js';
import { ShiftController } from './shift.controller.js';
import { ShiftPolicy } from './shift.policy.js';
import { ShiftRepository } from './shift.repository.js';
import { ShiftService } from './shift.service.js';

// Ca & đối soát: ca, khu vực nhận, bàn giao, chốt ca (UC-F01–F03). TV1.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// Global chỉ để cung cấp CurrentShift (BR-F01): module khác inject CurrentShift từ common, không import ShiftModule.
@Global()
@Module({
  imports: [AuditModule, SessionModule],
  controllers: [ShiftController],
  providers: [ShiftRepository, ShiftService, ShiftPolicy, { provide: CurrentShift, useClass: CurrentShiftProvider }],
  exports: [CurrentShift],
})
export class ShiftModule {}
