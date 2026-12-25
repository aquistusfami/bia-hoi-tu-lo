import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import {
  createTableSchema,
  updateTableSchema,
} from './table-admin.controller.js';
import { TableAdminService } from './table-admin.service.js';

// UC-G03 khu vực, bàn (#105): BR-A10, BR-F02, BR-G05.
const user = { id: 9, role: 'QUAN_CA' } as never;
const tx = {} as never;

function setup(status = 'AVAILABLE') {
  const row = { id: 1, code: 'A01', capacity: 4, areaId: 1, status };
  const admin = {
    findArea: vi.fn(async (id: number) =>
      id < 9 ? { id, name: `Khu ${id}` } : null,
    ),
    createArea: vi.fn(async (name: string) => ({ id: 3, name })),
    updateArea: vi.fn(async (id: number, name: string) => ({ id, name })),
    findTable: vi.fn(async (id: number) => (id === 1 ? row : null)),
    createTable: vi.fn(async (d: object) => ({ id: 5, ...d })),
    updateTable: vi.fn(async (_id: number, d: object) => ({ ...row, ...d })),
  };
  const tables = { lockByIds: vi.fn(), setStatus: vi.fn() };
  const audit = { record: vi.fn() };
  const prisma = {
    $transaction: vi.fn(async (fn: (t: never) => unknown) => fn(tx)),
  };
  const bookings = { assertNoBooking: vi.fn() };
  const service = new TableAdminService(
    admin as never,
    tables as never,
    audit as never,
    prisma as never,
    bookings as never,
  );
  return { service, admin, tables, audit, prisma, bookings };
}

describe('TableAdminService.updateTable', () => {
  it('bàn Trống: ngừng sử dụng, khóa hàng trước và ghi nhật ký cùng giao dịch (BR-G05)', async () => {
    const { service, tables, audit } = setup('AVAILABLE');
    await service.updateTable(user, 1, { status: 'OUT_OF_SERVICE' });
    expect(tables.lockByIds).toHaveBeenCalledWith([1], tx);
    expect(tables.setStatus).toHaveBeenCalledWith([1], 'OUT_OF_SERVICE', tx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'TABLE_UPDATED',
        actorId: 9,
        target: 'table:1',
      }),
      tx,
    );
  });

  it('bàn còn lượt đặt: không ngừng sử dụng được (BR-A13)', async () => {
    const { service, tables, bookings } = setup('AVAILABLE');
    bookings.assertNoBooking.mockRejectedValue(new ConflictException('còn lượt đặt'));
    await expect(
      service.updateTable(user, 1, { status: 'OUT_OF_SERVICE' }),
    ).rejects.toThrow('còn lượt đặt');
    expect(bookings.assertNoBooking).toHaveBeenCalledWith(1, tx);
    expect(tables.setStatus).not.toHaveBeenCalled();
  });

  it('bàn Ngừng sử dụng: dùng lại được', async () => {
    const { service, tables } = setup('OUT_OF_SERVICE');
    await service.updateTable(user, 1, { status: 'AVAILABLE' });
    expect(tables.setStatus).toHaveBeenCalledWith([1], 'AVAILABLE', tx);
  });

  it.each(['OCCUPIED', 'NEEDS_CLEANING'])(
    'bàn %s: không ngừng sử dụng được, 409 (BR-A10)',
    async (status) => {
      const { service, tables, admin } = setup(status);
      await expect(
        service.updateTable(user, 1, { status: 'OUT_OF_SERVICE' }),
      ).rejects.toThrow(ConflictException);
      expect(tables.setStatus).not.toHaveBeenCalled();
      expect(admin.updateTable).not.toHaveBeenCalled();
    },
  );

  it('bàn Chờ dọn: không mở lại bằng tay, lời báo nói đúng thao tác (BR-F10)', async () => {
    const { service, tables } = setup('NEEDS_CLEANING');
    await expect(
      service.updateTable(user, 1, { status: 'AVAILABLE' }),
    ).rejects.toThrow('chỉ bàn Ngừng sử dụng mới dùng lại được');
    expect(tables.setStatus).not.toHaveBeenCalled();
  });

  it('bàn đang Có khách: không đổi khu vực được (BR-F02)', async () => {
    const { service, admin } = setup('OCCUPIED');
    await expect(service.updateTable(user, 1, { areaId: 2 })).rejects.toThrow(
      'không đổi khu vực',
    );
    expect(admin.updateTable).not.toHaveBeenCalled();
  });

  it('bàn đang Có khách: vẫn sửa được sức chứa, gửi lại đúng khu vực cũ', async () => {
    const { service, admin } = setup('OCCUPIED');
    await service.updateTable(user, 1, { capacity: 6, areaId: 1 });
    expect(admin.updateTable).toHaveBeenCalledWith(
      1,
      { capacity: 6, areaId: 1 },
      tx,
    );
  });

  it('bàn hoặc khu vực không tồn tại: 404', async () => {
    const { service } = setup();
    await expect(service.updateTable(user, 2, { capacity: 6 })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.updateTable(user, 1, { areaId: 99 })).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('TableAdminService tạo, đổi tên', () => {
  it('tạo bàn ở khu vực không tồn tại: 404', async () => {
    const { service, admin } = setup();
    await expect(
      service.createTable(user, { code: 'C01', capacity: 4, areaId: 99 }),
    ).rejects.toThrow(NotFoundException);
    expect(admin.createTable).not.toHaveBeenCalled();
  });

  it('trùng mã bàn: 409', async () => {
    const { service, admin } = setup();
    admin.createTable.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await expect(
      service.createTable(user, { code: 'A01', capacity: 4, areaId: 1 }),
    ).rejects.toThrow('Mã bàn đã tồn tại');
  });

  it('đổi tên khu vực ghi tên trước và sau', async () => {
    const { service, audit } = setup();
    await service.renameArea(user, 1, 'Sân vườn');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AREA_UPDATED',
        before: { name: 'Khu 1' },
        after: { name: 'Sân vườn' },
      }),
      tx,
    );
  });
});

describe('kiểm dữ liệu vào', () => {
  it('sức chứa phải > 0, mã bàn viết hoa', () => {
    expect(
      createTableSchema.safeParse({ code: 'c01', capacity: 0, areaId: 1 })
        .success,
    ).toBe(false);
    expect(
      createTableSchema.parse({ code: ' c01 ', capacity: 4, areaId: 1 }).code,
    ).toBe('C01');
  });

  it('không cho đặt trạng thái Có khách, Chờ dọn bằng tay', () => {
    expect(updateTableSchema.safeParse({ status: 'OCCUPIED' }).success).toBe(
      false,
    );
  });
});
