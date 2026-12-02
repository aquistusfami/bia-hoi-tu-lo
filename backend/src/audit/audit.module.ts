import { Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';

// Nhật ký & báo cáo (UC-G05).
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
