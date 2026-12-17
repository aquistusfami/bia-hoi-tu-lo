import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import type { SessionClosingRepository } from './session-closing.repository.js';
import { SessionClosingService } from './session-closing.service.js';

const tx = {} as DbTx;
const now = new Date('2026-12-13T10:00:00Z');

function setup(session: { id: number; status: string } | null = { id: 5, status: 'AWAITING_PAYMENT' }) {
  const sessions = {
    lockById: vi.fn().mockResolvedValue(session && { ...session, qrToken: 'test-qr' }),
    openTableIds: vi.fn().mockResolvedValue([1, 2]),
    closeWrittenOff: vi.fn().mockResolvedValue(undefined),
  };
  const tables = { release: vi.fn().mockResolvedValue(['A01', 'A02']) };
  const service = new SessionClosingService(
    {} as never,
    sessions as unknown as SessionClosingRepository,
    tables as never,
    {} as never,
    { now: () => now } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, sessions, tables };
}

// UC-F04 A3, BR-E16: khách bỏ về, đóng phiên kèm khoản thất thu.
describe('SessionClosingService.closeWrittenOff', () => {
  it.each(['AWAITING_PAYMENT', 'SERVING'])('phiên %s: đóng thất thu, tháo bàn, bàn sang Chờ dọn', async (status) => {
    const { service, sessions, tables } = setup({ id: 5, status });
    const result = await service.closeWrittenOff(5, 120000, tx);
    expect(sessions.closeWrittenOff).toHaveBeenCalledWith(5, 120000, now, tx);
    expect(tables.release).toHaveBeenCalledWith([1, 2], tx);
    expect(result).toEqual({ sessionId: 5, qrToken: 'test-qr', tableIds: [1, 2] });
  });

  it('phiên đã thanh toán đủ: không phải thất thu, từ chối', async () => {
    const { service, sessions } = setup({ id: 5, status: 'PAID' });
    await expect(service.closeWrittenOff(5, 120000, tx)).rejects.toThrow(ConflictException);
    expect(sessions.closeWrittenOff).not.toHaveBeenCalled();
  });

  it('phiên đã đóng: từ chối, không ghi lại', async () => {
    const { service, sessions } = setup({ id: 5, status: 'CLOSED' });
    await expect(service.closeWrittenOff(5, 120000, tx)).rejects.toThrow('đã đóng');
    expect(sessions.closeWrittenOff).not.toHaveBeenCalled();
  });

  it('phiên không tồn tại: 404', async () => {
    const { service } = setup(null);
    await expect(service.closeWrittenOff(99, 120000, tx)).rejects.toThrow(NotFoundException);
  });

  it.each([0, -5, 1.5])('khoản thất thu %s không hợp lệ: từ chối, chưa khóa phiên', async (amount) => {
    const { service, sessions } = setup();
    await expect(service.closeWrittenOff(5, amount, tx)).rejects.toThrow(BadRequestException);
    expect(sessions.lockById).not.toHaveBeenCalled();
  });
});
