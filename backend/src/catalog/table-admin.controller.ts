import {
  Body,
  Controller,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { CatalogPolicy } from './catalog.policy.js';
import { TableAdminService } from './table-admin.service.js';

const areaSchema = z.object({
  name: z.string().trim().min(1, 'Tên khu vực không được trống').max(50),
});

const tableFields = {
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Mã bàn không được trống')
    .max(10),
  capacity: z
    .number()
    .int('Sức chứa phải là số nguyên')
    .positive('Sức chứa phải lớn hơn 0')
    .max(100),
  areaId: z.number().int().positive(),
};
export const createTableSchema = z.object(tableFields);
export const updateTableSchema = z
  .object(tableFields)
  .partial()
  .extend({ status: z.enum(['AVAILABLE', 'OUT_OF_SERVICE']).optional() });

// UC-G03 khu vực, bàn: chỉ quản ca (cùng quyền sửa danh mục, BR-G01).
@Controller()
export class TableAdminController {
  constructor(private readonly admin: TableAdminService) {}

  @Post('areas')
  @Can(CatalogPolicy, 'manageMenu')
  createArea(
    @CurrentUser() user: AuthUser,
    @Body({ schema: areaSchema }) body: z.infer<typeof areaSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.admin.createArea(user, body.name, device);
  }

  @Patch('areas/:id')
  @Can(CatalogPolicy, 'manageMenu')
  renameArea(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: areaSchema }) body: z.infer<typeof areaSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.admin.renameArea(user, id, body.name, device);
  }

  @Post('tables')
  @Can(CatalogPolicy, 'manageMenu')
  createTable(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createTableSchema })
    body: z.infer<typeof createTableSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.admin.createTable(user, body, device);
  }

  @Patch('tables/:id')
  @Can(CatalogPolicy, 'manageMenu')
  updateTable(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: updateTableSchema })
    body: z.infer<typeof updateTableSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.admin.updateTable(user, id, body, device);
  }
}
