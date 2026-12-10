import { Module } from '@nestjs/common';
import { ServeController } from './serve.controller.js';
import { ServeService } from './serve.service.js';
import { ServiceLinePolicy } from './service-line.policy.js';
import { ServiceLineRepository } from './service-line.repository.js';
import { SessionService } from './session.service.js';

// Phiên & order: phiên phục vụ, order, dòng món, trạng thái bàn (UC-A04, B01, B04, B05, C01, C02, D01–D03, F04, F05). TV2, TV3, TV5.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
// CurrentShift (BR-F01) inject thẳng từ ShiftModule toàn cục (#64), không import ShiftModule.
@Module({
  controllers: [ServeController],
  providers: [ServiceLinePolicy, ServiceLineRepository, ServeService, SessionService],
  exports: [SessionService],
})
export class SessionModule {}
