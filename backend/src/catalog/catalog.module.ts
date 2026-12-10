import { Module } from '@nestjs/common';
import { TableController } from './table.controller.js';
import { TablePolicy } from './table.policy.js';
import { TableRepository } from './table.repository.js';
import { TableService } from './table.service.js';

// Danh mục: khu vực, bàn, món, đơn vị bán, nhóm thuế, món hết / số suất còn (UC-G03). TV2 khu vực, bàn; TV3 thực đơn, đơn vị bán; TV1 phần ca.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  controllers: [TableController],
  providers: [TablePolicy, TableRepository, TableService],
  exports: [TableService],
})
export class CatalogModule {}
