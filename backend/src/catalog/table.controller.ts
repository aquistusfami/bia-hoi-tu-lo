import { Controller, Get } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { TablePolicy } from './table.policy.js';
import { TableService } from './table.service.js';

// Sơ đồ bàn (UC-A04). Kiểm quyền ở backend (BR-G01).
@Controller('floor-plan')
export class TableController {
  constructor(private readonly tables: TableService) {}

  @Get()
  @Can(TablePolicy, 'view')
  floorPlan() {
    return this.tables.floorPlan();
  }
}
