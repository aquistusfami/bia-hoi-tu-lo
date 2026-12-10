import { AuditController } from './audit.controller.js';
import { AuditPolicy } from './audit.policy.js';
import { Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';

// Nhật ký & báo cáo (UC-G05).
@Module({
  controllers: [AuditController],
  providers: [AuditService, AuditPolicy],
  exports: [AuditService],
})
export class AuditModule {}
