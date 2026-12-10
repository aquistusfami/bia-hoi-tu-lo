import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SessionClosingController } from './session-closing.controller.js';
import { SessionClosingRepository } from './session-closing.repository.js';
import { SessionClosingService } from './session-closing.service.js';
import { SessionLifecycleController } from './session-lifecycle.controller.js';
import { SessionLifecyclePolicy } from './session-lifecycle.policy.js';
import { SessionLifecycleRepository } from './session-lifecycle.repository.js';
import { SessionLifecycleService } from './session-lifecycle.service.js';
import { SessionTransferController } from './session-transfer.controller.js';
import { SessionTransferRepository } from './session-transfer.repository.js';
import { SessionTransferService } from './session-transfer.service.js';

// Phiên & order: phiên phục vụ, order, dòng món, trạng thái bàn (UC-A04, B01, B04, B05, C01, C02, D01–D03, F04, F05). TV2, TV3, TV5.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml: session ..> catalog, audit; gọi module khác qua service được export.
@Module({
  imports: [CatalogModule, AuditModule],
  controllers: [SessionLifecycleController, SessionClosingController, SessionTransferController],
  providers: [
    SessionLifecyclePolicy,
    SessionLifecycleRepository,
    SessionLifecycleService,
    SessionClosingRepository,
    SessionClosingService,
    SessionTransferRepository,
    SessionTransferService,
  ],
  exports: [SessionLifecycleService, SessionClosingService, SessionTransferService],
})
export class SessionModule {}
