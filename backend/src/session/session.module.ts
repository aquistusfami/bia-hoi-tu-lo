import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrderController } from './order.controller.js';
import { OrderLineService } from './order-line.service.js';
import { OrderRepository } from './order.repository.js';
import { OrderService } from './order.service.js';
import { SessionPolicy } from './session.policy.js';
import { SessionRepository } from './session.repository.js';
import { SessionService } from './session.service.js';

// Phiên & order: phiên phục vụ, order, dòng món, trạng thái bàn (UC-A04, B01, B04, B05, C01, C02, D01–D03, F04, F05). TV2, TV3, TV5.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  imports: [CatalogModule],
  controllers: [OrderController],
  providers: [
    SessionRepository,
    SessionService,
    SessionPolicy,
    OrderRepository,
    OrderService,
    OrderLineService,
  ],
  exports: [SessionRepository, SessionService, OrderRepository, OrderService, OrderLineService],
})
export class SessionModule {}
