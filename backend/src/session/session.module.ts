import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SessionLifecycleController } from './session-lifecycle.controller.js';
import { SessionLifecyclePolicy } from './session-lifecycle.policy.js';
import { SessionLifecycleRepository } from './session-lifecycle.repository.js';
import { SessionLifecycleService } from './session-lifecycle.service.js';

// Phiên & order: phiên phục vụ, order, dòng món, trạng thái bàn (UC-A04, B01, B04, B05, C01, C02, D01–D03, F04, F05). TV2, TV3, TV5.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml: session ..> catalog; gọi module khác qua service được export.
@Module({
  imports: [CatalogModule],
  controllers: [SessionLifecycleController],
  providers: [SessionLifecyclePolicy, SessionLifecycleRepository, SessionLifecycleService],
  exports: [SessionLifecycleService],
})
export class SessionModule {}
