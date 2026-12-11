import { Injectable } from '@nestjs/common';
import { type FloorPlanArea, TableRepository } from './table.repository.js';

// Danh mục khu vực, bàn (UC-G03 phần TV2) và sơ đồ bàn (UC-A04).
@Injectable()
export class TableService {
  constructor(private readonly tables: TableRepository) {}

  /** UC-A04 bước 1: các bàn theo khu vực kèm trạng thái. */
  floorPlan(): Promise<FloorPlanArea[]> {
    return this.tables.listAreasWithTables();
  }
}
