import { ConflictException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { TableService } from '../catalog/table.service.js';
import type { CurrentShift } from '../common/current-shift.js';
import type { PrismaService } from '../common/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { ReservationService } from '../reservation/reservation.service.js';
import type { SessionLifecycleRepository } from './session-lifecycle.repository.js';
import { SessionLifecycleService } from './session-lifecycle.service.js';

const user: AuthUser = { id: 7, username: 'pv01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
const tx = {};

function setup() {
  const prisma = { $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) };
  const tables = { occupy: vi.fn().mockResolvedValue(undefined) };
  const sessions = {
    create: vi.fn().mockResolvedValue({ id: 1, guestCount: 4, status: 'SERVING', openedAt: new Date(), qrToken: 'x', tableIds: [1, 2] }),
  };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 7, supervisorId: 1 }) };
  const reservations = {
    assertNotHeld: vi.fn().mockResolvedValue(undefined),
    lockBookedForCheckIn: vi.fn().mockResolvedValue({ id: 3, guestCount: 5, tableIds: [1, 2] }),
    markCheckedIn: vi.fn().mockResolvedValue(undefined),
  };
  const service = new SessionLifecycleService(
    prisma as unknown as PrismaService,
    sessions as unknown as SessionLifecycleRepository,
    tables as unknown as TableService,
    shift as unknown as CurrentShift,
    reservations as unknown as ReservationService,
  );
  return { service, tables, sessions, shift, reservations };
}

describe('SessionLifecycleService.open (UC-A04)', () => {
  it('bàn sang Có khách rồi tạo phiên với số khách và nhân viên phụ trách (BR-A10)', async () => {
    const { service, tables, sessions } = setup();
    const result = await service.open({ guestCount: 4, tableIds: [1, 2] }, user);
    expect(tables.occupy).toHaveBeenCalledWith([1, 2], tx);
    expect(sessions.create).toHaveBeenCalledWith(expect.objectContaining({ guestCount: 4, assignedStaffId: 7 }), [1, 2], tx);
    expect(tables.occupy.mock.invocationCallOrder[0]).toBeLessThan(sessions.create.mock.invocationCallOrder[0]);
    expect(result.id).toBe(1);
  });

  it('mỗi phiên một mã QR ngẫu nhiên, đủ dài (BR-B12)', async () => {
    const { service, sessions } = setup();
    await service.open({ guestCount: 2, tableIds: [1] }, user);
    await service.open({ guestCount: 2, tableIds: [2] }, user);
    const first = sessions.create.mock.calls[0][0].qrToken as string;
    const second = sessions.create.mock.calls[1][0].qrToken as string;
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(24);
  });

  it('id bàn trùng nhau chỉ tính một lần', async () => {
    const { service, tables } = setup();
    await service.open({ guestCount: 3, tableIds: [1, 1, 2] }, user);
    expect(tables.occupy).toHaveBeenCalledWith([1, 2], tx);
  });

  it('bàn không Trống: từ chối, không tạo phiên (BR-A10)', async () => {
    const { service, tables, sessions } = setup();
    tables.occupy.mockRejectedValue(new ConflictException('Bàn A01 đang Có khách'));
    await expect(service.open({ guestCount: 2, tableIds: [1] }, user)).rejects.toThrow(ConflictException);
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('chưa nhận ca: từ chối, không đụng bàn nào (BR-F01)', async () => {
    const { service, tables, shift } = setup();
    shift.require.mockRejectedValue(new Error('Chưa nhận ca'));
    await expect(service.open({ guestCount: 2, tableIds: [1] }, user)).rejects.toThrow('Chưa nhận ca');
    expect(tables.occupy).not.toHaveBeenCalled();
  });

  it('hai nhân viên mở trùng một bàn: chỉ mục duy nhất báo lỗi, trả 409 (BR-D09)', async () => {
    const { service, sessions } = setup();
    sessions.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['table_id'] },
      }),
    );
    await expect(service.open({ guestCount: 2, tableIds: [1] }, user)).rejects.toThrow(ConflictException);
  });

  it('bàn đang giữ cho lượt đặt: từ chối, không tạo phiên (BR-A04)', async () => {
    const { service, sessions, reservations } = setup();
    reservations.assertNotHeld.mockRejectedValue(new ConflictException('Đã có khách đặt bàn A01 lúc 19:00'));
    await expect(service.open({ guestCount: 2, tableIds: [1] }, user)).rejects.toThrow('Đã có khách đặt');
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('kiểm bàn bị giữ sau khi khóa bàn, để lượt đặt tạo cùng lúc không lọt (BR-A04)', async () => {
    const { service, tables, reservations } = setup();
    await service.open({ guestCount: 2, tableIds: [1] }, user);
    expect(reservations.assertNotHeld).toHaveBeenCalledWith([1], tx);
    expect(tables.occupy.mock.invocationCallOrder[0]).toBeLessThan(reservations.assertNotHeld.mock.invocationCallOrder[0]);
  });
});

describe('SessionLifecycleService.openFromReservation (UC-A04, BR-A08, BR-A09)', () => {
  it('nhận đủ bàn giữ, gắn lượt đặt với phiên và chuyển lượt sang Đã nhận khách', async () => {
    const { service, tables, sessions, reservations } = setup();
    await service.openFromReservation(3, user, 'tablet-01');
    expect(reservations.lockBookedForCheckIn).toHaveBeenCalledWith(3, tx);
    expect(tables.occupy).toHaveBeenCalledWith([1, 2], tx);
    expect(sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({ guestCount: 5, assignedStaffId: 7, reservationId: 3 }),
      [1, 2],
      tx,
    );
    expect(reservations.markCheckedIn).toHaveBeenCalledWith(3, 1, user, 'tablet-01', tx);
    expect(tables.occupy.mock.invocationCallOrder[0]).toBeLessThan(reservations.markCheckedIn.mock.invocationCallOrder[0]);
  });

  it('bàn giữ đang có khách: báo rõ, không tạo phiên và không đổi lượt đặt', async () => {
    const { service, tables, sessions, reservations } = setup();
    tables.occupy.mockRejectedValue(new ConflictException('Bàn S01 đang Có khách'));
    await expect(service.openFromReservation(3, user)).rejects.toThrow('Không nhận khách đặt được');
    expect(sessions.create).not.toHaveBeenCalled();
    expect(reservations.markCheckedIn).not.toHaveBeenCalled();
  });
});
