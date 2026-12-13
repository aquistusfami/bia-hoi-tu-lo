import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogPolicy } from './catalog.policy.js';
import { CatalogRepository } from './catalog.repository.js';
import { CatalogService } from './catalog.service.js';
import { ParamAdminService } from './param-admin.service.js';
import { ParamController } from './param.controller.js';
import { ParamPolicy } from './param.policy.js';
import { TableAdminController } from './table-admin.controller.js';
import { TableAdminRepository } from './table-admin.repository.js';
import { TableAdminService } from './table-admin.service.js';
import { TableController } from './table.controller.js';
import { TablePolicy } from './table.policy.js';
import { TableRepository } from './table.repository.js';
import { TableService } from './table.service.js';

// Danh mục: khu vực, bàn, món, đơn vị bán, nhóm thuế, món hết / số suất còn (UC-G03). TV2 khu vực, bàn; TV3 thực đơn, đơn vị bán; TV1 phần ca.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  imports: [AuditModule],
  controllers: [CatalogController, ParamController, TableController, TableAdminController],
  providers: [
    CatalogRepository,
    CatalogService,
    CatalogPolicy,
    ParamAdminService,
    ParamPolicy,
    TableRepository,
    TableService,
    TablePolicy,
    TableAdminRepository,
    TableAdminService,
  ],
  exports: [CatalogService, TableService],
})
export class CatalogModule {}