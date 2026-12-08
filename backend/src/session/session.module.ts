import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrderController } from './order.controller.js';
import { OrderLineService } from './order-line.service.js';
import { OrderRepository } from './order.repository.js';
import { OrderService } from './order.service.js';
import { SessionPolicy } from './session.policy.js';
import { SessionRepository } from './session.repository.js';
import { SessionService } from './session.service.js';

// Phiên & order: phiên phục vụ, order, dòng món (UC-B01, B04). TV2, TV3, TV5.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml: session ..> catalog, audit, common.
@Module({
  imports: [CatalogModule],
  controllers: [OrderController],
  providers: [SessionPolicy, SessionRepository, OrderRepository, OrderService, OrderLineService, SessionService],
  exports: [OrderService, OrderLineService, SessionService],
})
export class SessionModule {}
