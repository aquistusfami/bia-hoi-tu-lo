import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import type { TableService } from '../catalog/table.service.js';
import type { ClockService } from '../common/clock.service.js';
import type { CurrentShift } from '../common/current-shift.js';
import type { DomainEventBus } from '../common/domain-event.bus.js';
import type { PrismaService } from '../common/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { ReservationService } from '../reservation/reservation.service.js';
import type { SessionGroupRepository } from './session-group.repository.js';
import { SessionGroupService } from './session-group.service.js';

const user: AuthUser = { id: 7, username: 'pv01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
const tx = {} as Prisma.TransactionClient;
const now = new Date('2026-12-10T10:00:00Z');
const input = { tableIds: [3, 4], reason: 'PARTY_GREW' as const };

function setup(sessionStatus: string | null = 'SERVING') {
  const prisma = { $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) };
  const groups = {
    lockByIds: vi.fn().mockResolvedValue(sessionStatus ? [{ id: 5, status: sessionStatus }] : []),
    attach: vi.fn().mockResolvedValue(undefined),
    openTables: vi.fn().mockResolvedValue([{ tableId: 1, code: 'A01' }, { tableId: 3, code: 'A03' }, { tableId: 4, code: 'A04' }]),
    moveOrders: vi.fn().mockResolvedValue(2),
    moveTableLinks: vi.fn().mockResolvedValue(undefined),
    closeMerged: vi.fn().mockResolvedValue(3),
    addGuests: vi.fn().mockResolvedValue(7),
    bumpLineVersion: vi.fn().mockResolvedValue(undefined),
  };
  const tables = { occupy: vi.fn().mockResolvedValue(['A03', 'A04']) };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const events = { publish: vi.fn() };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 7, supervisorId: 1 }) };
  const reservations = { assertNotHeld: vi.fn().mockResolvedValue(undefined) };
  const service = new SessionGroupService(
    prisma as unknown as PrismaService,
    groups as unknown as SessionGroupRepository,
    tables as unknown as TableService,
    audit as unknown as AuditService,
    { now: () => now } as unknown as ClockService,
    events as unknown as DomainEventBus,
    shift as unknown as CurrentShift,
    reservations as unknown as ReservationService,
  );
  return { service, prisma, groups, tables, audit, events, shift, reservations };
}

describe('SessionGroupService.attachTables (UC-D02, BR-D03)', () => {
  it('ghép bàn Trống vào phiên: bàn sang Có khách, gắn liên kết, ghi nhật ký và báo sơ đồ (BR-D03, BR-G05)', async () => {
    const { service, groups, tables, audit, events } = setup();
    const result = await service.attachTables(5, input, user, 'tablet-01');

    expect(tables.occupy).toHaveBeenCalledWith([3, 4], tx);
    expect(groups.attach).toHaveBeenCalledWith(5, [3, 4], now, tx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SESSION_TABLES_ATTACHED',
        actorId: 7,
        device: 'tablet-01',
        before: { tableIds: [] },
        after: { tableIds: [3, 4], tableCodes: ['A03', 'A04'] },
        reason: 'khách đông thêm',
      }),
      tx,
    );
    expect(events.publish).toHaveBeenCalledWith('session.table_changed', {
      sessionId: 5,
      fromTableIds: [],
      toTableIds: [3, 4],
      toTableCodes: ['A01', 'A03', 'A04'],
      changedAt: now,
    });
    expect(result).toEqual({ sessionId: 5, tableIds: [3, 4], tableCodes: ['A03', 'A04'] });
  });

  it('phiên Đã thanh toán nhưng khách chưa rời vẫn ghép thêm bàn được (BR-D03, BR-E14)', async () => {
    const { service } = setup('PAID');
    await expect(service.attachTables(5, input, user)).resolves.toMatchObject({ tableCodes: ['A03', 'A04'] });
  });

  it('bàn thêm không Trống: từ chối, không gắn, không phát sự kiện (A2)', async () => {
    const { service, groups, tables, events } = setup();
    tables.occupy.mockRejectedValue(new ConflictException('Bàn A03 đang Có khách'));

    await expect(service.attachTables(5, input, user)).rejects.toThrow(ConflictException);
    expect(groups.attach).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('bàn thêm đang giữ cho khách đặt: từ chối, không gắn (BR-A04)', async () => {
    const { service, groups, events, reservations } = setup();
    reservations.assertNotHeld.mockRejectedValue(new ConflictException('Đã có khách đặt bàn A03 lúc 19:00'));
    await expect(service.attachTables(5, input, user)).rejects.toThrow('Đã có khách đặt');
    expect(groups.attach).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('phiên đã đóng: từ chối trước khi đổi bàn (A5)', async () => {
    const { service, tables, events } = setup('CLOSED');
    await expect(service.attachTables(5, input, user)).rejects.toThrow(ConflictException);
    expect(tables.occupy).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('phiên không tồn tại: 404, không đổi bàn', async () => {
    const { service, tables } = setup(null);
    await expect(service.attachTables(5, input, user)).rejects.toThrow('không tồn tại');
    expect(tables.occupy).not.toHaveBeenCalled();
  });

  it('chọn lý do "khác" mà không có ghi chú: từ chối trước khi mở giao dịch (BR-G05)', async () => {
    const { service, prisma } = setup();
    await expect(service.attachTables(5, { ...input, reason: 'OTHER' }, user)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('hai nhân viên cùng ghép một bàn: chỉ mục duy nhất báo lỗi, trả 409, không phát sự kiện (BR-D09)', async () => {
    const { service, groups, events } = setup();
    groups.attach.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['table_id'] },
      }),
    );

    await expect(service.attachTables(5, input, user)).rejects.toThrow(ConflictException);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('chưa nhận ca: từ chối, không đổi bàn (BR-F01)', async () => {
    const { service, shift, tables } = setup();
    shift.require.mockRejectedValue(new Error('Chưa nhận ca'));
    await expect(service.attachTables(5, input, user)).rejects.toThrow('Chưa nhận ca');
    expect(tables.occupy).not.toHaveBeenCalled();
  });
});

describe('SessionGroupService.mergeInto (UC-D02 A1, BR-D05)', () => {
  it('chuyển order và bàn sang phiên còn lại, đóng phiên bị gộp lý do đã gộp, tăng lineVersion (BR-D05, BR-E05)', async () => {
    const { service, groups } = setup();
    groups.openTables
      .mockResolvedValueOnce([{ tableId: 11, code: 'A11' }])
      .mockResolvedValueOnce([{ tableId: 10, code: 'A10' }])
      .mockResolvedValueOnce([
        { tableId: 10, code: 'A10' },
        { tableId: 11, code: 'A11' },
      ]);

    const result = await service.mergeInto(9, 5, now, tx);

    expect(groups.moveOrders).toHaveBeenCalledWith(9, 5, tx);
    expect(groups.moveTableLinks).toHaveBeenCalledWith(9, 5, [11], now, tx);
    expect(groups.closeMerged).toHaveBeenCalledWith(9, now, tx);
    expect(groups.addGuests).toHaveBeenCalledWith(5, 3, tx); // số khách là tổng hai phiên
    expect(groups.bumpLineVersion).toHaveBeenCalledWith(5, tx);
    expect(result).toEqual({
      movedTableIds: [11],
      movedTableCodes: ['A11'],
      intoTableIdsBefore: [10],
      intoTableIds: [10, 11],
      intoTableCodes: ['A10', 'A11'],
      orderCount: 2,
      movedGuestCount: 3,
      guestCount: 7,
    });
  });
});
