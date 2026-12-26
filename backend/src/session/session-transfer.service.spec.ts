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
import type { SessionClosingRepository } from './session-closing.repository.js';
import type { SessionTransferRepository } from './session-transfer.repository.js';
import { SessionTransferService } from './session-transfer.service.js';

const user: AuthUser = { id: 7, username: 'pv01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
const tx = {};
const now = new Date('2026-12-10T10:00:00Z');
const input = { fromTableId: 1, toTableId: 2, reason: 'PARTY_GREW' as const };

function setup(sessionStatus: string | null = 'SERVING') {
  const prisma = { $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) };
  const locks = { lockById: vi.fn().mockResolvedValue(sessionStatus ? { id: 5, status: sessionStatus } : null) };
  const links = {
    hasOpenTable: vi.fn().mockResolvedValue(true),
    moveTable: vi.fn().mockResolvedValue(undefined),
    openCodes: vi.fn().mockResolvedValue(['A02', 'A07']),
  };
  const tables = {
    occupy: vi.fn().mockResolvedValue(['A02']),
    release: vi.fn().mockResolvedValue(['A01']),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const events = { publish: vi.fn() };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 7, supervisorId: 1 }) };
  const reservations = { assertNotHeld: vi.fn().mockResolvedValue(undefined) };
  const service = new SessionTransferService(
    prisma as unknown as PrismaService,
    locks as unknown as SessionClosingRepository,
    links as unknown as SessionTransferRepository,
    tables as unknown as TableService,
    audit as unknown as AuditService,
    { now: () => now } as unknown as ClockService,
    events as unknown as DomainEventBus,
    shift as unknown as CurrentShift,
    reservations as unknown as ReservationService,
  );
  return { service, prisma, links, tables, audit, events, shift, reservations };
}

describe('SessionTransferService.transfer (UC-D01)', () => {
  it('bàn đích sang Có khách, bàn nguồn sang Chờ dọn, phiên gắn sang bàn đích (BR-D01)', async () => {
    const { service, tables, links } = setup();
    const result = await service.transfer(5, input, user);
    expect(tables.occupy).toHaveBeenCalledWith([2], tx);
    expect(tables.release).toHaveBeenCalledWith([1], tx);
    expect(links.moveTable).toHaveBeenCalledWith(5, 1, 2, now, tx);
    expect(result).toEqual({ sessionId: 5, fromTableId: 1, toTableId: 2, toTableCode: 'A02' });
  });

  it('báo vị trí mới cho bếp/quầy qua sự kiện sau khi giao dịch xong (BR-D02)', async () => {
    const { service, events } = setup();
    await service.transfer(5, input, user);
    expect(events.publish).toHaveBeenCalledWith('session.table_changed', {
      sessionId: 5,
      fromTableIds: [1],
      toTableIds: [2],
      toTableCodes: ['A02', 'A07'], // phiên đang ghép thêm A07
      changedAt: now,
    });
  });

  it('nhật ký ghi người chuyển, thiết bị, bàn cũ và mới, lý do (BR-G05)', async () => {
    const { service, audit } = setup();
    await service.transfer(5, input, user, 'tablet-01');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'SESSION_TABLE_TRANSFERRED',
        actorId: 7,
        device: 'tablet-01',
        before: { tableId: 1, tableCode: 'A01' },
        after: { tableId: 2, tableCode: 'A02' },
        reason: 'khách đông thêm',
      }),
      tx,
    );
  });

  it('phiên Đã thanh toán nhưng khách chưa rời vẫn chuyển được (BR-D01)', async () => {
    const { service } = setup('PAID');
    await expect(service.transfer(5, input, user)).resolves.toMatchObject({ toTableId: 2 });
  });

  it('phiên đã đóng: không chuyển, không đổi bàn nào, không phát sự kiện (A6)', async () => {
    const { service, tables, events } = setup('CLOSED');
    await expect(service.transfer(5, input, user)).rejects.toThrow(ConflictException);
    expect(tables.occupy).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('bàn nguồn không thuộc phiên: từ chối (A6)', async () => {
    const { service, links, tables } = setup();
    links.hasOpenTable.mockResolvedValue(false);
    await expect(service.transfer(5, input, user)).rejects.toThrow('không thuộc phiên');
    expect(tables.occupy).not.toHaveBeenCalled();
  });

  it('bàn đích không Trống: từ chối, không chuyển, không phát sự kiện (A2, BR-D01)', async () => {
    const { service, tables, links, events } = setup();
    tables.occupy.mockRejectedValue(new ConflictException('Bàn A02 đang Có khách'));
    await expect(service.transfer(5, input, user)).rejects.toThrow(ConflictException);
    expect(tables.release).not.toHaveBeenCalled();
    expect(links.moveTable).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('chọn lý do "khác" mà không có ghi chú: từ chối trước khi mở giao dịch (BR-G05)', async () => {
    const { service, prisma } = setup();
    await expect(service.transfer(5, { ...input, reason: 'OTHER' }, user)).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('bàn đích đang bị giữ cho lượt đặt: từ chối, không chuyển (BR-A04, BR-D01)', async () => {
    const { service, reservations, links, events } = setup();
    reservations.assertNotHeld.mockRejectedValue(new ConflictException('Đã có khách đặt bàn A02 lúc 19:00'));
    await expect(service.transfer(5, input, user)).rejects.toThrow('Đã có khách đặt');
    expect(reservations.assertNotHeld).toHaveBeenCalledWith([2], tx);
    expect(links.moveTable).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('bàn đích trùng bàn nguồn: từ chối', async () => {
    const { service } = setup();
    await expect(service.transfer(5, { ...input, toTableId: 1 }, user)).rejects.toThrow(BadRequestException);
  });

  it('hai nhân viên cùng chuyển vào một bàn: chỉ mục duy nhất báo lỗi, trả 409, không phát sự kiện (A4, BR-D09)', async () => {
    const { service, links, events } = setup();
    links.moveTable.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['table_id'] },
      }),
    );
    await expect(service.transfer(5, input, user)).rejects.toThrow(ConflictException);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('chưa nhận ca: từ chối, không khóa phiên (BR-F01)', async () => {
    const { service, shift, tables } = setup();
    shift.require.mockRejectedValue(new Error('Chưa nhận ca'));
    await expect(service.transfer(5, input, user)).rejects.toThrow('Chưa nhận ca');
    expect(tables.occupy).not.toHaveBeenCalled();
  });
});
