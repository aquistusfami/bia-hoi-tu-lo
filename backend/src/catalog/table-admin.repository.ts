import { Injectable } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';

export interface TableData {
  code: string;
  capacity: number;
  areaId: number;
}

// Ghi bảng area, dining_table cho UC-G03. Khóa hàng và đổi trạng thái dùng TableRepository.
@Injectable()
export class TableAdminRepository {
  findArea(id: number, tx: DbTx) {
    return tx.area.findUnique({ where: { id } });
  }

  createArea(name: string, tx: DbTx) {
    return tx.area.create({ data: { name } });
  }

  updateArea(id: number, name: string, tx: DbTx) {
    return tx.area.update({ where: { id }, data: { name } });
  }

  findTable(id: number, tx: DbTx) {
    return tx.table.findUnique({ where: { id } });
  }

  createTable(data: TableData, tx: DbTx) {
    return tx.table.create({ data });
  }

  updateTable(id: number, data: Partial<TableData>, tx: DbTx) {
    return tx.table.update({ where: { id }, data });
  }
}
