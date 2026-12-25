import { Injectable } from '@nestjs/common';
import type { PrepStation } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

export interface SaleUnitInput {
  id?: number;
  name: string;
  price: number;
  bottlesPerUnit?: number | null;
  refundPerBottle?: number | null;
  returnable?: boolean;
}

export interface CreateMenuItemData {
  name: string;
  station: PrepStation;
  isAlcohol: boolean;
  quickServe: boolean;
  active: boolean;
  taxGroupId: number;
  saleUnits: SaleUnitInput[];
}

export interface UpdateMenuItemData {
  name?: string;
  station?: PrepStation;
  isAlcohol?: boolean;
  quickServe?: boolean;
  active?: boolean;
  taxGroupId?: number;
}

const menuItemInclude = {
  taxGroup: { select: { id: true, name: true } },
  saleUnits: { orderBy: { id: 'asc' as const } },
} as const;

// Chỉ repository này truy cập các bảng thuộc module catalog: menu_item, sale_unit, tax_group, area.
@Injectable()
export class CatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  findMenu(
    filter: { includeInactive?: boolean; quickServeOnly?: boolean; station?: PrepStation },
    tx?: DbTx,
  ) {
    return this.prisma.client(tx).menuItem.findMany({
      where: {
        ...(filter.includeInactive ? {} : { active: true }),
        ...(filter.quickServeOnly ? { quickServe: true, soldOut: false } : {}),
        ...(filter.station ? { station: filter.station } : {}),
      },
      include: menuItemInclude,
      // Ưu tiên món ra nhanh lên đầu phục vụ tư vấn NV03.
      orderBy: [{ quickServe: 'desc' }, { name: 'asc' }],
    });
  }

  findMenuItemById(id: number, tx?: DbTx) {
    return this.prisma.client(tx).menuItem.findUnique({
      where: { id },
      include: menuItemInclude,
    });
  }

  createTaxGroup(name: string, forAlcohol: boolean, tx: DbTx) {
    return tx.taxGroup.create({ data: { name, forAlcohol } });
  }

  findTaxGroups(tx?: DbTx) {
    return this.prisma.client(tx).taxGroup.findMany({ orderBy: { id: 'asc' } });
  }

  findTaxGroupById(id: number, tx?: DbTx) {
    return this.prisma.client(tx).taxGroup.findUnique({ where: { id } });
  }

  createMenuItem(data: CreateMenuItemData, tx?: DbTx) {
    return this.prisma.client(tx).menuItem.create({
      data: {
        name: data.name,
        station: data.station,
        isAlcohol: data.isAlcohol,
        quickServe: data.quickServe,
        active: data.active,
        taxGroupId: data.taxGroupId,
        saleUnits: {
          create: data.saleUnits.map((u) => ({
            name: u.name,
            price: u.price,
            bottlesPerUnit: u.bottlesPerUnit ?? null,
            refundPerBottle: u.refundPerBottle ?? null,
            returnable: u.returnable,
          })),
        },
      },
      include: menuItemInclude,
    });
  }

  updateMenuItem(id: number, data: UpdateMenuItemData, tx?: DbTx) {
    return this.prisma.client(tx).menuItem.update({
      where: { id },
      data,
      include: menuItemInclude,
    });
  }

  async replaceOrUpdateSaleUnits(menuItemId: number, units: SaleUnitInput[], tx: DbTx) {
    // Trường bỏ trống khi sửa thì giữ nguyên giá trị đang có, không ghi đè số người khác vừa sửa.
    for (const u of units) {
      if (u.id) {
        await tx.saleUnit.updateMany({
          where: { id: u.id, menuItemId },
          data: {
            name: u.name,
            price: u.price,
            bottlesPerUnit: u.bottlesPerUnit,
            refundPerBottle: u.refundPerBottle,
            returnable: u.returnable,
          },
        });
      } else {
        await tx.saleUnit.upsert({
          where: { menuItemId_name: { menuItemId, name: u.name } },
          update: {
            price: u.price,
            bottlesPerUnit: u.bottlesPerUnit,
            refundPerBottle: u.refundPerBottle,
            returnable: u.returnable,
          },
          create: {
            menuItemId,
            name: u.name,
            price: u.price,
            bottlesPerUnit: u.bottlesPerUnit ?? null,
            refundPerBottle: u.refundPerBottle ?? null,
            returnable: u.returnable,
          },
        });
      }
    }
    return this.findMenuItemById(menuItemId, tx);
  }

  setSoldOut(id: number, soldOut: boolean, tx?: DbTx) {
    return this.prisma.client(tx).menuItem.update({
      where: { id },
      data: { soldOut },
      include: menuItemInclude,
    });
  }

  findSaleUnitWithMenuItem(saleUnitId: number, tx?: DbTx) {
    return this.prisma.client(tx).saleUnit.findUnique({
      where: { id: saleUnitId },
      include: { menuItem: true },
    });
  }

  findSaleUnitsByIds(ids: number[], tx?: DbTx) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.prisma.client(tx).saleUnit.findMany({
      where: { id: { in: ids } },
      include: {
        menuItem: { select: { id: true, name: true, station: true, isAlcohol: true, taxGroupId: true } },
      },
    });
  }

  findAreasByIds(areaIds: number[], tx?: DbTx) {
    if (areaIds.length === 0) return Promise.resolve([]);
    return this.prisma.client(tx).area.findMany({
      where: { id: { in: areaIds } },
      select: { id: true, name: true },
      orderBy: { id: 'asc' },
    });
  }
}
