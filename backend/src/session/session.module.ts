import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DispatchPolicy } from '../dispatch/dispatch.policy.js';
import { ReservationModule } from '../reservation/reservation.module.js';
import { CancelRequestController } from './cancel-request.controller.js';
import { CancelRequestRepository } from './cancel-request.repository.js';
import { CancelRequestService } from './cancel-request.service.js';
import { LineReplacementController } from './line-replacement.controller.js';
import { LineReplacementService } from './line-replacement.service.js';
import { OrderController } from './order.controller.js';
import { OrderLineService } from './order-line.service.js';
import { OrderRepository } from './order.repository.js';
import { OrderService } from './order.service.js';
import { QrTrackingController } from './qr-tracking.controller.js';
import { ReturnRequestController } from './return-request.controller.js';
import { ReturnPolicy } from './return-request.policy.js';
import { ReturnRequestRepository } from './return-request.repository.js';
import { ReturnRequestService } from './return-request.service.js';
import { ServeController } from './serve.controller.js';
import { ServeService } from './serve.service.js';
import { SessionClosingController } from './session-closing.controller.js';
import { SessionClosingRepository } from './session-closing.repository.js';
import { SessionClosingService } from './session-closing.service.js';
import { SessionLifecycleController } from './session-lifecycle.controller.js';
import { SessionLifecyclePolicy } from './session-lifecycle.policy.js';
import { SessionLifecycleRepository } from './session-lifecycle.repository.js';
import { SessionLifecycleService } from './session-lifecycle.service.js';
import { SessionGroupRepository } from './session-group.repository.js';
import { SessionGroupService } from './session-group.service.js';
import { SessionTransferController } from './session-transfer.controller.js';
import { SessionTransferRepository } from './session-transfer.repository.js';
import { SessionTransferService } from './session-transfer.service.js';
import { SessionPolicy } from './session.policy.js';
import { SessionRepository } from './session.repository.js';
import { ServiceLinePolicy } from './service-line.policy.js';
import { ServiceLineRepository } from './service-line.repository.js';
import { SessionService } from './session.service.js';

// Phiên & order: phiên phục vụ, order, dòng món, trạng thái bàn (UC-A04, B01, B04, B05, C01, C02, D01–D03, E01 trả đồ, F04, F05). TV2, TV3, TV5.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// CurrentShift (BR-F01) inject thẳng từ ShiftModule toàn cục (#64), không import ShiftModule.
// BilledLineGuard (BR-E08) inject từ BilledLineModule toàn cục của payment, không import PaymentModule (tránh vòng payment → session).
@Module({
  imports: [AuditModule, AuthModule, CatalogModule, ReservationModule],
  controllers: [
    CancelRequestController,
    LineReplacementController,
    OrderController,
    QrTrackingController,
    ReturnRequestController,
    ServeController,
    SessionClosingController,
    SessionLifecycleController,
    SessionTransferController,
  ],
  providers: [
    CancelRequestRepository,
    CancelRequestService,
    DispatchPolicy, // route bếp/quầy trả lời yêu cầu hủy (CancelRequestController)
    LineReplacementService,
    OrderLineService,
    OrderRepository,
    OrderService,
    ReturnPolicy,
    ReturnRequestRepository,
    ReturnRequestService,
    SessionClosingRepository,
    SessionClosingService,
    SessionLifecyclePolicy,
    SessionLifecycleRepository,
    SessionLifecycleService,
    SessionGroupRepository,
    SessionGroupService,
    SessionTransferRepository,
    SessionTransferService,
    SessionPolicy,
    SessionRepository,
    SessionService,
    ServiceLinePolicy,
    ServiceLineRepository,
    ServeService,
  ],
  // CancelRequestService.findPendingForStation: dispatch đọc yêu cầu hủy chờ trạm (mục 3.2).
  // ReturnRequestService.hasPending: payment chặn tạm tính khi còn đồ trả chờ quầy bia (UC-E01 A5).
  exports: [
    CancelRequestService,
    OrderLineService,
    ReturnRequestService,
    SessionService,
    SessionLifecycleService,
    SessionClosingService,
    SessionGroupService,
    SessionTransferService,
  ],
})
export class SessionModule {}
