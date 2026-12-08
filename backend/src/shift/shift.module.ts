import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { SessionModule } from '../session/session.module.js';
import { ShiftController } from './shift.controller.js';
import { ShiftPolicy } from './shift.policy.js';
import { ShiftRepository } from './shift.repository.js';
import { ShiftService } from './shift.service.js';

// Ca & đối soát: ca, khu vực nhận, bàn giao, chốt ca (UC-F01–F03). TV1.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// Module khác import ShiftModule và gọi ShiftService.getCurrentShift(staffId) để kiểm BR-F01.
@Module({
  imports: [AuditModule, SessionModule],
  controllers: [ShiftController],
  providers: [ShiftRepository, ShiftService, ShiftPolicy],
  exports: [ShiftService],
})
export class ShiftModule {}
