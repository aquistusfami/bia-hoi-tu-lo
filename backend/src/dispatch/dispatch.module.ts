import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SessionModule } from '../session/session.module.js';
import { DispatchPolicy } from './dispatch.policy.js';
import { DispatchService } from './dispatch.service.js';
import { PrepTicketRepository } from './prep-ticket.repository.js';
import { StationController } from './station.controller.js';

// Điều phối bếp/quầy: phiếu bếp/quầy (UC-B02, B03). TV3.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml: dispatch ..> session, catalog, audit, common.
@Module({
  imports: [SessionModule, CatalogModule, AuditModule],
  controllers: [StationController],
  providers: [DispatchPolicy, PrepTicketRepository, DispatchService],
  exports: [DispatchService],
})
export class DispatchModule {}
