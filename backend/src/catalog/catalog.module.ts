import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CatalogPolicy } from './catalog.policy.js';
import { CatalogRepository } from './catalog.repository.js';
import { CatalogService } from './catalog.service.js';

// Danh mục: khu vực, bàn, món, đơn vị bán, nhóm thuế, món hết / số suất còn (UC-G03). TV2 khu vực, bàn; TV3 thực đơn, đơn vị bán; TV1 phần ca.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  controllers: [CatalogController],
  providers: [CatalogRepository, CatalogService, CatalogPolicy],
  exports: [CatalogService],
})
export class CatalogModule {}
