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
    updateMenuItem: ReturnType<typeof vi.fn>;
    replaceOrUpdateSaleUnits: ReturnType<typeof vi.fn>;
    setSoldOut: ReturnType<typeof vi.fn>;
  };
  let audit: { record: ReturnType<typeof vi.fn> };
  let service: CatalogService;

  beforeEach(() => {
    repo = {
      findMenu: vi.fn().mockResolvedValue([]),
      findMenuItemById: vi.fn(),
      // Dữ liệu mẫu: 1 = đồ ăn (8% tới 31/12/2026), 2 = bia rượu (BR-H01).
      findTaxGroupById: vi.fn(async (id: number) =>
        id === 1 ? { id, name: 'Đồ ăn', forAlcohol: false } : id === 2 ? { id, name: 'Bia, rượu', forAlcohol: true } : null,
      ),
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
      updateMenuItem: vi.fn(async (id, data) => ({ id, name: 'Bia hơi', station: 'BAR', quickServe: false, active: true, isAlcohol: true, taxGroupId: 2, ...data })),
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

  it('BR-H01: món bia, rượu không thêm được vào nhóm thuế không phải bia rượu, kể cả khi sửa món', async () => {
    const beer = { name: 'Bia chai', station: 'BAR' as const, isAlcohol: true, quickServe: false, active: true, saleUnits: [{ name: 'chai', price: 20000 }] };
    await expect(service.createMenuItem(manager, { ...beer, taxGroupId: 1 })).rejects.toThrow(BadRequestException);
    expect(repo.createMenuItem).not.toHaveBeenCalled();
    // món không cồn vào nhóm đồ ăn vẫn được
    await service.createMenuItem(manager, { ...beer, name: 'Trà đá', isAlcohol: false, taxGroupId: 1 });

    repo.findMenuItemById.mockResolvedValue({ id: 3, name: 'Bia chai', isAlcohol: true, taxGroupId: 2, saleUnits: [] });
    // đổi nhóm thuế của món bia sang nhóm đồ ăn
    await expect(service.updateMenuItem(manager, 3, { taxGroupId: 1 })).rejects.toThrow(BadRequestException);
    repo.findMenuItemById.mockResolvedValue({ id: 4, name: 'Nước chanh', isAlcohol: false, taxGroupId: 1, saleUnits: [] });
    // bật cờ bia rượu cho món đang ở nhóm đồ ăn
    await expect(service.updateMenuItem(manager, 4, { isAlcohol: true })).rejects.toThrow(BadRequestException);
    expect(repo.updateMenuItem).not.toHaveBeenCalled();
    // bật cờ và chuyển sang nhóm bia rượu cùng lúc thì được
    await service.updateMenuItem(manager, 4, { isAlcohol: true, taxGroupId: 2 });
    expect(repo.updateMenuItem).toHaveBeenCalledTimes(1);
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
