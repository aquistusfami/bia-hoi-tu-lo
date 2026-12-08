import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogPolicy } from './catalog.policy.js';
import { CatalogRepository } from './catalog.repository.js';
import { CatalogService } from './catalog.service.js';

// Danh mục: khu vực, bàn, món, đơn vị bán, nhóm thuế, món hết (UC-G03). TV2 khu vực, bàn; TV3 thực đơn, đơn vị bán.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  imports: [AuditModule],
  controllers: [CatalogController],
  providers: [CatalogPolicy, CatalogRepository, CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
