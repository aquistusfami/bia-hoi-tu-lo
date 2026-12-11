import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrderController } from './order.controller.js';
import { OrderLineService } from './order-line.service.js';
import { OrderRepository } from './order.repository.js';
import { OrderService } from './order.service.js';
import { ReturnRequestController } from './return-request.controller.js';
import { ReturnPolicy } from './return-request.policy.js';
import { ReturnRequestRepository } from './return-request.repository.js';
import { ReturnRequestService } from './return-request.service.js';
import { ServeController } from './serve.controller.js';
import { ServeService } from './serve.service.js';
import { SessionPolicy } from './session.policy.js';
import { SessionRepository } from './session.repository.js';
import { ServiceLinePolicy } from './service-line.policy.js';
import { ServiceLineRepository } from './service-line.repository.js';
import { SessionService } from './session.service.js';

// Phiên & order: phiên phục vụ, order, dòng món, trạng thái bàn (UC-A04, B01, B04, B05, C01, C02, D01–D03, E01 trả đồ, F04, F05). TV2, TV3, TV5.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// CurrentShift (BR-F01) inject thẳng từ ShiftModule toàn cục (#64), không import ShiftModule.
@Module({
  imports: [AuditModule, CatalogModule],
  controllers: [OrderController, ReturnRequestController, ServeController],
  providers: [
    OrderLineService,
    OrderRepository,
    OrderService,
    ReturnPolicy,
    ReturnRequestRepository,
    ReturnRequestService,
    SessionPolicy,
    SessionRepository,
    SessionService,
    ServiceLinePolicy,
    ServiceLineRepository,
    ServeService,
  ],
  // ReturnRequestService.hasPending: payment chặn tạm tính khi còn đồ trả chờ quầy bia (UC-E01 A5).
  exports: [OrderLineService, ReturnRequestService, SessionService],
})
export class SessionModule {}
