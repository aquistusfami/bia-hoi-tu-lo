import { Body, Controller, Get, Headers, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import type { PrepStation } from '../generated/prisma/client.js';
import { CatalogPolicy } from './catalog.policy.js';
import { CatalogService } from './catalog.service.js';

const saleUnitSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().trim().min(1, 'Tên đơn vị bán không được trống').max(50),
  price: z.number().int('Giá bán phải là số nguyên đồng').min(0, 'Giá bán phải >= 0'),
  bottlesPerUnit: z.number().int().positive().nullable().optional(),
  refundPerBottle: z.number().int().min(0).nullable().optional(),
  returnable: z.boolean().optional(), // P07; bỏ trống khi sửa thì giữ nguyên
});

const createMenuItemSchema = z.object({
  name: z.string().trim().min(1, 'Tên món không được trống').max(120),
  station: z.enum(['KITCHEN', 'BAR']),
  isAlcohol: z.boolean().default(false),
  quickServe: z.boolean().default(false),
  active: z.boolean().default(true),
  taxGroupId: z.number().int().positive(),
  saleUnits: z.array(saleUnitSchema).min(1, 'Phải có ít nhất một đơn vị bán'),
});

const updateMenuItemSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  station: z.enum(['KITCHEN', 'BAR']).optional(),
  isAlcohol: z.boolean().optional(),
  quickServe: z.boolean().optional(),
  active: z.boolean().optional(),
  taxGroupId: z.number().int().positive().optional(),
  reason: z.string().trim().max(500).optional(),
});

const upsertSaleUnitsSchema = z.object({
  saleUnits: z.array(saleUnitSchema).min(1, 'Phải có ít nhất một đơn vị bán'),
  reason: z.string().trim().max(500).optional(),
});

// UC-G03 (phần TV3): danh mục thực đơn & đơn vị bán.
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('menu')
  @Can(CatalogPolicy, 'readMenu')
  getMenu(
    @CurrentUser() user: AuthUser,
    @Query('includeInactive') includeInactive?: string,
    @Query('quickServe') quickServe?: string,
    @Query('station') station?: string,
  ) {
    const validStation: PrepStation | undefined = station === 'KITCHEN' || station === 'BAR' ? station : undefined;
    return this.catalog.getMenu(
      {
        includeInactive: includeInactive === 'true',
        quickServeOnly: quickServe === 'true',
        station: validStation,
      },
      user.role,
    );
  }

  @Get('tax-groups')
  @Can(CatalogPolicy, 'manageMenu')
  listTaxGroups() {
    return this.catalog.listTaxGroups();
  }

  @Post('menu-items')
  @Can(CatalogPolicy, 'manageMenu')
  createMenuItem(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createMenuItemSchema }) body: z.infer<typeof createMenuItemSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.catalog.createMenuItem(user, body, device);
  }

  @Patch('menu-items/:id')
  @Can(CatalogPolicy, 'manageMenu')
  updateMenuItem(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: updateMenuItemSchema }) body: z.infer<typeof updateMenuItemSchema>,
    @Headers('user-agent') device?: string,
  ) {
    const { reason, ...data } = body;
    return this.catalog.updateMenuItem(user, id, data, reason, device);
  }

  @Put('menu-items/:id/sale-units')
  @Can(CatalogPolicy, 'manageMenu')
  upsertSaleUnits(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: upsertSaleUnitsSchema }) body: z.infer<typeof upsertSaleUnitsSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.catalog.upsertSaleUnits(user, id, body.saleUnits, body.reason, device);
  }
}
