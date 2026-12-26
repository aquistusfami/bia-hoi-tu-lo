import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import type { TableService } from '../catalog/table.service.js';
import type { ClockService } from '../common/clock.service.js';
import type { CurrentShift } from '../common/current-shift.js';
import type { ParamService } from '../common/param.service.js';
import type { PrismaService } from '../common/prisma.service.js';
import type { DbTx } from '../common/prisma.service.js';
import type { Role } from '../generated/prisma/client.js';
import type { PhoneCipher } from './phone-cipher.js';
import type { ReservationRepository, ReservationRow } from './reservation.repository.js';
import { ReservationService } from './reservation.service.js';

const user: AuthUser = { id: 7, username: 'pv01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
const tx = {} as DbTx;
const now = new Date(2026, 11, 15, 10, 0, 0, 0);
const arrival = new Date(2026, 11, 15, 19, 0, 0, 0);

const bookedRow = (over: Partial<ReservationRow> = {}): ReservationRow => ({
  id: 1,
  customerName: 'Anh Minh',
  phone: 'enc:0900000000',
  guestCount: 4,
  arrivalTime: arrival,
  note: null,
  status: 'BOOKED',
  extendedUntil: null,
  createdAt: now,
  tables: [{ table: { id: 1, code: 'A01', capacity: 4 } }],
  session: null,
  ...over,
});

const lockedRow = (over: Record<string, unknown> = {}) => ({
  id: 1,
  status: 'BOOKED' as const,
  customerName: 'Anh Minh',
  guestCount: 4,
  arrivalTime: arrival,
  extendedUntil: null,
  ...over,
});

function setup() {
  const prisma = { $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) };
  const repo = {
    create: vi.fn().mockResolvedValue(bookedRow()),
    update: vi.fn().mockResolvedValue(bookedRow()),
    findById: vi.fn().mockResolvedValue(bookedRow()),
    lockById: vi.fn().mockResolvedValue(lockedRow()),
    tableIdsOf: vi.fn().mockResolvedValue([1]),
    replaceTables: vi.fn().mockResolvedValue(undefined),
    setStatus: vi.fn().mockResolvedValue(undefined),
    conflictingTableIds: vi.fn().mockResolvedValue([]),
    heldForTables: vi.fn().mockResolvedValue([]),
    heldUntil: vi.fn().mockResolvedValue([]),
    firstBookedAt: vi.fn().mockResolvedValue(null),
    endedBefore: vi.fn().mockResolvedValue([]),
    anonymize: vi.fn().mockResolvedValue(undefined),
    listInWindow: vi.fn().mockResolvedValue([]),
  };
  const tableRows = [
    { id: 1, code: 'A01', capacity: 4, status: 'AVAILABLE' },
    { id: 2, code: 'A02', capacity: 2, status: 'AVAILABLE' },
  ];
  const tables = {
    lockForBooking: vi.fn(async (ids: number[]) => tableRows.filter((t) => ids.includes(t.id))),
    floorPlan: vi.fn().mockResolvedValue([
      { id: 1, name: 'Tầng 1', tables: [{ id: 1, code: 'A01', capacity: 4, status: 'AVAILABLE' }] },
    ]),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const clock = { now: () => now };
  const paramValues: Record<string, unknown> = {
    P01: { minutes: 20 },
    P02: { minutes: 150 },
    P03: { minutes: 30 },
    P04: { minutes: 60 },
    P12: { days: 90 },
  };
  const params = { get: vi.fn(async (code: string) => paramValues[code]) };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 7, supervisorId: 1 }) };
  const phones = {
    encrypt: vi.fn((plain: string) => `enc:${plain}`),
    decrypt: vi.fn((stored: string) => (stored.startsWith('enc:') ? stored.slice(4) : null)),
  };
  const service = new ReservationService(
    prisma as unknown as PrismaService,
    repo as unknown as ReservationRepository,
    tables as unknown as TableService,
    audit as unknown as AuditService,
    clock as unknown as ClockService,
    params as unknown as ParamService,
    shift as unknown as CurrentShift,
    phones as unknown as PhoneCipher,
  );
  return { service, prisma, repo, tables, audit, params, shift, phones };
}

const createInput = {
  customerName: 'Anh Minh',
  phone: '0901234567',
  guestCount: 4,
  arrivalTime: arrival,
  note: 'Sinh nhật',
  tableIds: [1],
};

const asUser = (role: Role): AuthUser => ({ ...user, role });

describe('ReservationService (UC-A01–A03)', () => {
  it('tạo lượt đặt: khóa bàn, lưu SĐT mã hóa, ghi nhật ký; SĐT đầy đủ cho phục vụ (BR-G05, BR-G06)', async () => {
    const { service, repo, tables, audit } = setup();
    const result = await service.create(createInput, user, 'tablet-01');
    expect(tables.lockForBooking).toHaveBeenCalledWith([1], tx);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ phone: 'enc:0901234567', guestCount: 4 }), [1], tx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'RESERVATION_CREATED', actorId: 7, device: 'tablet-01', target: 'reservation:1' }),
      tx,
    );
    expect(result.phone).toBe('0900000000');
    expect(result.tables).toEqual([{ id: 1, code: 'A01', capacity: 4 }]);
  });

  it('giờ đến đã qua: từ chối trước khi mở giao dịch (BR-A01)', async () => {
    const { service, prisma } = setup();
    await expect(service.create({ ...createInput, arrivalTime: new Date(2026, 11, 15, 9, 59) }, user)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('thiếu sức chứa: báo thiếu bao nhiêu chỗ, không lưu lượt đặt (BR-A02)', async () => {
    const { service, repo } = setup();
    await expect(service.create({ ...createInput, guestCount: 6 }, user)).rejects.toThrow('thiếu 2 chỗ');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('bàn đã có lượt BOOKED chồng khung giờ: từ chối, không lưu lượt trùng (BR-A03, A4)', async () => {
    const { service, repo } = setup();
    repo.conflictingTableIds.mockResolvedValue([1]);
    await expect(service.create(createInput, user)).rejects.toThrow(ConflictException);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('customerName được cắt khoảng trắng thừa', async () => {
    const { service, repo } = setup();
    await service.create({ ...createInput, customerName: '  Anh Minh  ' }, user);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ customerName: 'Anh Minh' }), [1], tx);
  });

  it('sửa lượt BOOKED: kiểm lại sức chứa và khung giờ, bỏ qua chính lượt đang sửa (BR-A05)', async () => {
    const { service, repo, tables } = setup();
    const result = await service.update(1, { guestCount: 3 }, user);
    expect(repo.lockById).toHaveBeenCalledWith(1, tx);
    expect(tables.lockForBooking).toHaveBeenCalledWith([1], tx);
    expect(repo.conflictingTableIds).toHaveBeenCalledWith([1], arrival, new Date(2026, 11, 15, 22), 180, 1, tx);
    expect(repo.update).toHaveBeenCalledWith(1, expect.objectContaining({ guestCount: 3 }), tx);
    expect(result.id).toBe(1);
  });

  it('sửa lượt không còn BOOKED: từ chối', async () => {
    const { service, repo } = setup();
    repo.lockById.mockResolvedValue(lockedRow({ status: 'CHECKED_IN' }));
    await expect(service.update(1, { guestCount: 3 }, user)).rejects.toThrow(ConflictException);
  });

  it('hủy lượt đặt: chuyển CANCELLED, lý do vào nhật ký, không xóa bản ghi (BR-A06, BR-G05)', async () => {
    const { service, repo, audit } = setup();
    await service.cancel(1, 'CUSTOMER_CHANGED_MIND', undefined, user, 'tablet-01');
    expect(repo.setStatus).toHaveBeenCalledWith(1, 'CANCELLED', tx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RESERVATION_CANCELLED',
        actorId: 7,
        device: 'tablet-01',
        reason: 'khách đổi ý',
        after: { status: 'CANCELLED' },
      }),
      tx,
    );
  });

  it('hủy khi đã nhận khách: từ chối (chỉ sửa/hủy khi BOOKED)', async () => {
    const { service, repo } = setup();
    repo.lockById.mockResolvedValue(lockedRow({ status: 'CHECKED_IN' }));
    await expect(service.cancel(1, 'CUSTOMER_CHANGED_MIND', undefined, user)).rejects.toThrow(ConflictException);
    expect(repo.setStatus).not.toHaveBeenCalled();
  });

  it('chọn lý do "khác" mà không nhập ghi chú: từ chối (BR-G05)', async () => {
    const { service, prisma } = setup();
    await expect(service.cancel(1, 'OTHER', ' ', user)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('quá giờ đến + P01: gia hạn một lần thêm đúng P01 kể từ lúc xác nhận (BR-A07)', async () => {
    const { service, repo } = setup();
    repo.lockById.mockResolvedValue(lockedRow({ arrivalTime: new Date(2026, 11, 15, 9, 30) }));
    await service.extend(1, user);
    expect(repo.update).toHaveBeenCalledWith(1, { extendedUntil: new Date(2026, 11, 15, 10, 20) }, tx);
  });

  it('gia hạn lần hai: từ chối (BR-A07 một lần)', async () => {
    const { service, repo } = setup();
    repo.lockById.mockResolvedValue(
      lockedRow({ arrivalTime: new Date(2026, 11, 15, 9, 30), extendedUntil: new Date(2026, 11, 15, 10, 5) }),
    );
    await expect(service.extend(1, user)).rejects.toThrow('một lần');
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('chưa quá giờ hẹn: không gia hạn', async () => {
    const { service, repo } = setup();
    repo.lockById.mockResolvedValue(lockedRow({ arrivalTime: new Date(2026, 11, 15, 10, 10) }));
    await expect(service.extend(1, user)).rejects.toThrow(ConflictException);
  });

  it('xác nhận không đến: chuyển NO_SHOW, nhật ký ghi người xác nhận (BR-A07, BR-G05)', async () => {
    const { service, repo, audit } = setup();
    repo.lockById.mockResolvedValue(lockedRow({ arrivalTime: new Date(2026, 11, 15, 9, 30) }));
    await service.noShow(1, user, 'tablet-01');
    expect(repo.setStatus).toHaveBeenCalledWith(1, 'NO_SHOW', tx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'RESERVATION_NO_SHOW', actorId: 7, after: expect.objectContaining({ confirmedBy: 7 }) }),
      tx,
    );
  });

  it('danh sách: SĐT đầy đủ cho vai có quyền đặt bàn, vai khác thấy che (BR-G06)', async () => {
    const { service, repo } = setup();
    repo.listInWindow.mockResolvedValue([bookedRow()]);
    const [full] = await service.list({ date: '2026-12-15' }, asUser('PHUC_VU'));
    const [masked] = await service.list({ date: '2026-12-15' }, asUser('BEP'));
    expect(full.phone).toBe('0900000000');
    expect(masked.phone).not.toBe('0900000000');
    expect(masked.phone).toContain('*');
  });

  it('tìm theo SĐT trên bản đã giải mã (BR-G06)', async () => {
    const { service, repo } = setup();
    repo.listInWindow.mockResolvedValue([bookedRow()]);
    const found = await service.list({ date: '2026-12-15', q: '0900' }, user);
    const missing = await service.list({ date: '2026-12-15', q: '0999' }, user);
    expect(found).toHaveLength(1);
    expect(missing).toHaveLength(0);
  });

  it('bàn đang bị giữ: chặn khách vãng lai, nêu bàn và giờ đặt (BR-A04)', async () => {
    const { service, repo } = setup();
    repo.heldForTables.mockResolvedValue([{ tableId: 1, code: 'A01', arrivalTime: new Date(2026, 11, 15, 10, 30) }]);
    await expect(service.assertNotHeld([1], tx)).rejects.toThrow('bàn A01');
    expect(repo.heldForTables).toHaveBeenCalledWith([1], new Date(2026, 11, 15, 11), tx);
  });

  it('không có lượt đặt giữ bàn: cho qua (BR-A04)', async () => {
    const { service } = setup();
    await expect(service.assertNotHeld([1], tx)).resolves.toBeUndefined();
  });

  it('danh sách bàn bị giữ lấy trong cửa sổ P04 (BR-A04)', async () => {
    const { service, repo } = setup();
    await service.heldTables();
    expect(repo.heldUntil).toHaveBeenCalledWith(new Date(2026, 11, 15, 11));
  });

  it('bàn còn trống: bỏ bàn đã có lượt đặt chồng khung giờ (UC-A01 A2)', async () => {
    const { service, repo } = setup();
    repo.conflictingTableIds.mockResolvedValue([1]);
    expect(await service.available(new Date(2026, 11, 15, 19))).toEqual([]);
  });

  it('dọn SĐT quá P12: xóa SĐT, tên viết tắt, đúng mốc 90 ngày (BR-G07)', async () => {
    const { service, repo } = setup();
    repo.endedBefore.mockResolvedValue([{ id: 5, customerName: 'Nguyễn Văn An' }]);
    const count = await service.purgeExpiredPhones();
    expect(repo.endedBefore).toHaveBeenCalledWith(new Date(now.getTime() - 90 * 24 * 60 * 60_000), tx);
    expect(repo.anonymize).toHaveBeenCalledWith(5, 'N. V. A.', tx);
    expect(count).toBe(1);
  });

  it('chưa nhận ca: không tạo lượt đặt (BR-F01)', async () => {
    const { service, repo, shift } = setup();
    shift.require.mockRejectedValue(new Error('Chưa nhận ca'));
    await expect(service.create(createInput, user)).rejects.toThrow('Chưa nhận ca');
    expect(repo.create).not.toHaveBeenCalled();
  });
});

describe('ReservationService.assertNoBooking (BR-A13)', () => {
  it('còn lượt đặt thì 409 kèm giờ, ngày; hết lượt đặt thì qua', async () => {
    const { service, repo } = setup();
    await expect(service.assertNoBooking(1, tx)).resolves.toBeUndefined();
    repo.firstBookedAt.mockResolvedValue(arrival);
    await expect(service.assertNoBooking(1, tx)).rejects.toThrow('lúc 19:00 ngày 15/12');
  });
});

describe('ReservationService: bàn vừa ngừng sử dụng (BR-A13)', () => {
  const off = [
    { id: 1, code: 'A01', capacity: 4, status: 'OUT_OF_SERVICE' },
    { id: 2, code: 'A02', capacity: 4, status: 'AVAILABLE' },
  ];
  it('không tạo lượt đặt, không đổi lượt đặt sang bàn đó', async () => {
    const { service, repo, tables } = setup();
    tables.lockForBooking.mockImplementation(async (ids: number[]) => off.filter((t) => ids.includes(t.id)));
    await expect(service.create(createInput, user)).rejects.toThrow('Bàn A01 đang ngừng sử dụng');
    repo.tableIdsOf.mockResolvedValue([2]);
    await expect(service.update(1, { tableIds: [1] }, user)).rejects.toThrow('Bàn A01 đang ngừng sử dụng');
    expect(repo.create).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('lượt đang nằm ở bàn ngừng sử dụng thì vẫn sửa và đổi sang bàn khác được', async () => {
    const { service, repo, tables } = setup();
    tables.lockForBooking.mockImplementation(async (ids: number[]) => off.filter((t) => ids.includes(t.id)));
    await service.update(1, { tableIds: [2] }, user);
    expect(repo.replaceTables).toHaveBeenCalledWith(1, [2], tx);
  });
});
