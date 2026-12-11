import { BadRequestException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CatalogService } from './catalog.service.js';

describe('CatalogService (UC-G03, BR-B02, BR-B03, BR-G05, BR-G09)', () => {
  const manager: AuthUser = { id: 1, username: 'quanca01', fullName: 'Quản ca 01', role: 'QUAN_CA' };
  let repo: {
    findMenu: ReturnType<typeof vi.fn>;
    findMenuItemById: ReturnType<typeof vi.fn>;
    findTaxGroupById: ReturnType<typeof vi.fn>;
    createMenuItem: ReturnType<typeof vi.fn>;
    replaceOrUpdateSaleUnits: ReturnType<typeof vi.fn>;
    setSoldOut: ReturnType<typeof vi.fn>;
  };
  let audit: { record: ReturnType<typeof vi.fn> };
  let service: CatalogService;

  beforeEach(() => {
    repo = {
      findMenu: vi.fn().mockResolvedValue([]),
      findMenuItemById: vi.fn(),
      findTaxGroupById: vi.fn().mockResolvedValue({ id: 1, name: 'Đồ ăn' }),
      createMenuItem: vi.fn(async (data) => ({
        id: 10,
        ...data,
        soldOut: false,
        saleUnits: data.saleUnits.map((u: { name: string; price: number }, i: number) => ({ id: i + 1, ...u })),
      })),
      replaceOrUpdateSaleUnits: vi.fn(async (menuItemId, units) => ({
        id: menuItemId,
        name: 'Bia hơi',
        saleUnits: units.map((u: { id?: number; name: string; price: number }, i: number) => ({
          id: u.id ?? i + 1,
          name: u.name,
          price: u.price,
        })),
      })),
      setSoldOut: vi.fn(async (id, soldOut) => ({ id, soldOut })),
    };
    audit = { record: vi.fn() };
    const prisma = {
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({})),
    };
    service = new CatalogService(prisma as never, repo as never, audit as never);
  });

  it('chỉ quản ca mới xem được món ngừng bán trong thực đơn (UC-G03 A1)', async () => {
    await service.getMenu({ includeInactive: true }, 'PHUC_VU');
    expect(repo.findMenu).toHaveBeenCalledWith({ includeInactive: false });

    await service.getMenu({ includeInactive: true }, 'QUAN_CA');
    expect(repo.findMenu).toHaveBeenCalledWith({ includeInactive: true });
  });

  it('thêm món mới thành công kèm đơn vị bán và ghi nhật ký (UC-G03)', async () => {
    const created = await service.createMenuItem(manager, {
      name: 'Bia hơi',
      station: 'BAR',
      isAlcohol: true,
      quickServe: true,
      active: true,
      taxGroupId: 2,
      saleUnits: [{ name: 'cốc', price: 15000 }],
    });

    expect(created.id).toBe(10);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'MENU_ITEM_CREATED', actorId: 1 }), {});
  });

  it('từ chối khi thiếu đơn vị bán hoặc giá âm (UC-G03 A2)', async () => {
    await expect(
      service.createMenuItem(manager, {
        name: 'Món lỗi',
        station: 'KITCHEN',
        isAlcohol: false,
        quickServe: false,
        active: true,
        taxGroupId: 1,
        saleUnits: [],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createMenuItem(manager, {
        name: 'Món giá âm',
        station: 'KITCHEN',
        isAlcohol: false,
        quickServe: false,
        active: true,
        taxGroupId: 1,
        saleUnits: [{ name: 'đĩa', price: -100 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('bắt buộc nhập lý do khi sửa giá đơn vị bán và ghi nhật ký trước/sau (BR-G05, BR-G09)', async () => {
    repo.findMenuItemById.mockResolvedValue({
      id: 1,
      name: 'Bia hơi',
      saleUnits: [{ id: 5, name: 'cốc', price: 15000 }],
    });

    await expect(
      service.upsertSaleUnits(manager, 1, [{ id: 5, name: 'cốc', price: 18000 }], undefined),
    ).rejects.toThrow(BadRequestException);

    await service.upsertSaleUnits(manager, 1, [{ id: 5, name: 'cốc', price: 18000 }], 'Tăng giá nhập');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'PRICE_UPDATED',
        reason: 'Tăng giá nhập',
        before: { saleUnits: [{ id: 5, name: 'cốc', price: 15000 }] },
        after: { saleUnits: [{ id: 5, name: 'cốc', price: 18000 }] },
      }),
      {},
    );
  });
});
