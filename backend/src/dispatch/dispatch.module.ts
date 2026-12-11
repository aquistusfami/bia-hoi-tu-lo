import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SessionModule } from '../session/session.module.js';
import { DispatchPolicy } from './dispatch.policy.js';
import { DispatchService } from './dispatch.service.js';
import { PrepTicketRepository } from './prep-ticket.repository.js';
import { StationController } from './station.controller.js';

// Điều phối bếp/quầy: phiếu bếp/quầy (UC-B02, B03). TV3.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  imports: [AuditModule, CatalogModule, SessionModule],
  controllers: [StationController],
  providers: [DispatchPolicy, DispatchService, PrepTicketRepository],
  exports: [DispatchService],
})
export class DispatchModule {}
