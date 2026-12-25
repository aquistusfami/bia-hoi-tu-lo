import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { type DbTx, isUniqueViolation, PrismaService } from '../common/prisma.service.js';
import type { PrepStation } from '../generated/prisma/client.js';
import {
  CatalogRepository,
  type CreateMenuItemData,
  type SaleUnitInput,
  type UpdateMenuItemData,
} from './catalog.repository.js';

/** BR-H01: món bia, rượu chỉ gắn vào nhóm thuế bia rượu, để không bao giờ được áp mức giảm. */
function requireAlcoholGroup(isAlcohol: boolean, taxGroup: { name: string; forAlcohol: boolean }) {
  if (isAlcohol && !taxGroup.forAlcohol)
    throw new BadRequestException(
      `Món bia, rượu phải thuộc nhóm thuế bia rượu, không được gắn vào nhóm "${taxGroup.name}" (BR-H01)`,
    );
}

export interface SaleUnitInfo {
  id: number;
  menuItemId: number;
  menuItemName: string;
  station: PrepStation;
  name: string;
  price: number;
  bottlesPerUnit: number | null;
  refundPerBottle: number | null;
  taxGroupId: number;
  isAlcohol: boolean;
}

export interface AreaSummary {
  id: number;
  name: string;
}

// UC-G03 (phần TV3): quản lý thực đơn, đơn vị bán, giá; cung cấp tra cứu cho session, dispatch, payment, shift.
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: CatalogRepository,
    private readonly audit: AuditService,
  ) {}

  getMenu(
    filter: { includeInactive?: boolean; quickServeOnly?: boolean; station?: PrepStation } = {},
    userRole?: AuthUser['role'],
  ) {
    // Chỉ quản ca xem được món đã ngừng bán (UC-G03 A1).
    const includeInactive = Boolean(filter.includeInactive && userRole === 'QUAN_CA');
    return this.repo.findMenu({ ...filter, includeInactive });
  }

  createTaxGroup(name: string, forAlcohol: boolean, tx: DbTx) {
    return this.repo.createTaxGroup(name, forAlcohol, tx);
  }

  listTaxGroups() {
    return this.repo.findTaxGroups();
  }

  async createMenuItem(user: AuthUser, input: CreateMenuItemData, device?: string) {
    this.validateSaleUnits(input.saleUnits);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const taxGroup = await this.repo.findTaxGroupById(input.taxGroupId, tx);
        if (!taxGroup) throw new NotFoundException('Nhóm thuế không tồn tại');
        requireAlcoholGroup(input.isAlcohol, taxGroup); // BR-H01

        const created = await this.repo.createMenuItem(input, tx);
        await this.audit.record(
          {
            action: 'MENU_ITEM_CREATED',
            actorId: user.id,
            device,
            target: `menu_item:${created.id}`,
            after: {
              name: created.name,
              station: created.station,
              taxGroupId: created.taxGroupId,
              saleUnits: created.saleUnits.map((u) => ({ name: u.name, price: u.price })),
            },
          },
          tx,
        );
        return created;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Tên món hoặc đơn vị bán đã tồn tại');
      }
      throw err;
    }
  }

  async updateMenuItem(user: AuthUser, id: number, input: UpdateMenuItemData, reason?: string, device?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await this.repo.findMenuItemById(id, tx);
        if (!existing) throw new NotFoundException('Món không tồn tại');

        if (input.taxGroupId !== undefined || input.isAlcohol !== undefined) {
          const taxGroup = await this.repo.findTaxGroupById(input.taxGroupId ?? existing.taxGroupId, tx);
          if (!taxGroup) throw new NotFoundException('Nhóm thuế không tồn tại');
          requireAlcoholGroup(input.isAlcohol ?? existing.isAlcohol, taxGroup); // BR-H01
        }

        const updated = await this.repo.updateMenuItem(id, input, tx);
        await this.audit.record(
          {
            action: 'MENU_ITEM_UPDATED',
            actorId: user.id,
            device,
            target: `menu_item:${id}`,
            before: {
              name: existing.name,
              station: existing.station,
              isAlcohol: existing.isAlcohol,
              quickServe: existing.quickServe,
              active: existing.active,
              taxGroupId: existing.taxGroupId,
            },
            after: {
              name: updated.name,
              station: updated.station,
              isAlcohol: updated.isAlcohol,
              quickServe: updated.quickServe,
              active: updated.active,
              taxGroupId: updated.taxGroupId,
            },
            reason,
          },
          tx,
        );
        return updated;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Tên món đã tồn tại');
      }
      throw err;
    }
  }

  // BR-G05, BR-G09: sửa giá đơn vị bán ghi nhật ký trước/sau + lý do; chỉ áp dụng cho lượt gọi sau đó.
  async upsertSaleUnits(
    user: AuthUser,
    menuItemId: number,
    saleUnits: SaleUnitInput[],
    reason: string | undefined,
    device?: string,
  ) {
    this.validateSaleUnits(saleUnits);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await this.repo.findMenuItemById(menuItemId, tx);
        if (!existing) throw new NotFoundException('Món không tồn tại');

        const priceChanged = saleUnits.some((u) => {
          const prev = u.id
            ? existing.saleUnits.find((e) => e.id === u.id)
            : existing.saleUnits.find((e) => e.name === u.name);
          return prev !== undefined && prev.price !== u.price;
        });

        if (priceChanged && (!reason || !reason.trim())) {
          throw new BadRequestException('Vui lòng nhập lý do khi thay đổi giá bán');
        }

        const updated = await this.repo.replaceOrUpdateSaleUnits(menuItemId, saleUnits, tx);
        if (!updated) throw new NotFoundException('Món không tồn tại');

        await this.audit.record(
          {
            action: priceChanged ? 'PRICE_UPDATED' : 'SALE_UNITS_UPDATED',
            actorId: user.id,
            device,
            target: `menu_item:${menuItemId}`,
            before: { saleUnits: existing.saleUnits.map((u) => ({ id: u.id, name: u.name, price: u.price, returnable: u.returnable })) },
            after: { saleUnits: updated.saleUnits.map((u) => ({ id: u.id, name: u.name, price: u.price, returnable: u.returnable })) },
            reason,
          },
          tx,
        );
        return updated;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException('Tên đơn vị bán bị trùng trong cùng một món');
      }
      throw err;
    }
  }

  // UC-B03 / BR-B10, BR-B11: cập nhật trạng thái còn/hết món (nhị phân, không trừ tồn kho).
  async setAvailability(menuItemId: number, soldOut: boolean, tx?: DbTx) {
    const existing = await this.repo.findMenuItemById(menuItemId, tx);
    if (!existing) throw new NotFoundException('Món không tồn tại');
    return this.repo.setSoldOut(menuItemId, soldOut, tx);
  }

  async findMenuItem(menuItemId: number, tx?: DbTx) {
    return this.repo.findMenuItemById(menuItemId, tx);
  }

  // Dùng cho OrderService (BR-B02, BR-B03): lấy thông tin món + đơn vị bán để kiểm tra khả dụng và chốt giá.
  async getSaleUnitForOrder(saleUnitId: number, tx?: DbTx) {
    const unit = await this.repo.findSaleUnitWithMenuItem(saleUnitId, tx);
    if (!unit) throw new NotFoundException('Đơn vị bán không tồn tại');
    return unit;
  }

  // Hợp đồng cho module Thanh toán (nhom-eh-phan-tich-thiet-ke.md 6.2): quy cách két, giá hoàn chai, nhóm thuế.
  async getSaleUnits(ids: number[], tx?: DbTx): Promise<SaleUnitInfo[]> {
    const rows = await this.repo.findSaleUnitsByIds(ids, tx);
    return rows.map((r) => ({
      id: r.id,
      menuItemId: r.menuItemId,
      menuItemName: r.menuItem.name,
      station: r.menuItem.station,
      name: `${r.menuItem.name} (${r.name})`,
      price: r.price,
      bottlesPerUnit: r.bottlesPerUnit,
      refundPerBottle: r.refundPerBottle,
      taxGroupId: r.menuItem.taxGroupId,
      isAlcohol: r.menuItem.isAlcohol,
    }));
  }

  // Hợp đồng cho module Ca & đối soát (nhom-fg-phan-tich-thiet-ke.md 3.2): đọc tên khu vực theo danh sách ID.
  findAreasByIds(areaIds: number[], tx?: DbTx): Promise<AreaSummary[]> {
    return this.repo.findAreasByIds(areaIds, tx);
  }

  private validateSaleUnits(units: SaleUnitInput[]): void {
    if (units.length === 0) {
      throw new BadRequestException('Món phải có ít nhất một đơn vị bán');
    }
    const seen = new Set<string>();
    for (const u of units) {
      const key = u.name.trim().toLowerCase();
      if (seen.has(key)) {
        throw new BadRequestException(`Trùng tên đơn vị bán "${u.name}"`);
      }
      seen.add(key);

      if (u.price < 0) {
        throw new BadRequestException('Đơn giá phải >= 0');
      }
      if ((u.bottlesPerUnit != null && u.bottlesPerUnit <= 0) || (u.refundPerBottle != null && u.refundPerBottle < 0)) {
        throw new BadRequestException('Quy cách két và giá hoàn chai không hợp lệ');
      }
    }
  }
}
