import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { ParamAdminService } from './param-admin.service.js';
import { ParamController } from './param.controller.js';
import { ParamPolicy } from './param.policy.js';

// Danh mục: khu vực, bàn, món, đơn vị bán, nhóm thuế, món hết / số suất còn (UC-G03). TV2 khu vực, bàn; TV3 thực đơn, đơn vị bán; TV1 phần ca.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  imports: [AuditModule],
  controllers: [ParamController],
  providers: [ParamAdminService, ParamPolicy], // UC-G03 phần tham số P (TV1)
})
export class CatalogModule {}
