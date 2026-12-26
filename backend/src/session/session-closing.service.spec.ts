import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import type { TableService } from '../catalog/table.service.js';
import type { BilledLineGuard } from '../common/billed-line.guard.js';
import type { ClockService } from '../common/clock.service.js';
import type { CurrentShift } from '../common/current-shift.js';
import type { PrismaService } from '../common/prisma.service.js';
import type { SessionClosingRepository } from './session-closing.repository.js';
import { SessionClosingService } from './session-closing.service.js';

const user: AuthUser = { id: 7, username: 'pv01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
const tx = {};
const now = new Date('2026-12-10T10:00:00Z');

function setup(session: { id: number; status: string } | null = { id: 5, status: 'PAID' }) {
  const prisma = { $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) };
  const sessions = {
    lockById: vi.fn().mockResolvedValue(session && { ...session, qrToken: 'test-qr' }),
    openTableIds: vi.fn().mockResolvedValue([1, 2]),
    close: vi.fn().mockResolvedValue(undefined),
    hasChargeableLines: vi.fn().mockResolvedValue(true),
  };
  const tables = {
    release: vi.fn().mockResolvedValue(undefined),
    markCleaned: vi.fn().mockResolvedValue(undefined),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const clock = { now: () => now };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 7, supervisorId: 1 }) };
  const billed = { hasPaymentActivity: vi.fn().mockResolvedValue(false), discardUnpaid: vi.fn().mockResolvedValue([]) };
  const realtime = { notifyQr: vi.fn() };
  const service = new SessionClosingService(
    prisma as unknown as PrismaService,
    sessions as unknown as SessionClosingRepository,
    tables as unknown as TableService,
    audit as unknown as AuditService,
    clock as unknown as ClockService,
    shift as unknown as CurrentShift,
    billed as unknown as BilledLineGuard,
    realtime as never,
  );
  return { service, sessions, tables, audit, shift, billed, realtime };
}

describe('SessionClosingService.close (UC-F04)', () => {
  it('phiên đã thanh toán, khách đã rời: đóng phiên, tháo bàn, bàn sang Chờ dọn (BR-E14)', async () => {
    const { service, sessions, tables, realtime } = setup();
    const result = await service.close(5, true, user);
    expect(realtime.notifyQr).toHaveBeenCalledWith('test-qr', 'session.closed', {});
    expect(sessions.close).toHaveBeenCalledWith(5, now, tx);
    expect(tables.release).toHaveBeenCalledWith([1, 2], tx);
    expect(result).toEqual({ sessionId: 5, tableIds: [1, 2] });
  });

  it.each(['SERVING', 'AWAITING_PAYMENT'])('phiên %s còn phải trả: từ chối, giữ nguyên (BR-E16)', async (status) => {
    const { service, sessions, tables } = setup({ id: 5, status });
    await expect(service.close(5, true, user)).rejects.toThrow(ConflictException);
    expect(sessions.close).not.toHaveBeenCalled();
    expect(tables.release).not.toHaveBeenCalled();
  });

  it('phiên đã đóng: báo lỗi, không đóng lại', async () => {
    const { service, sessions } = setup({ id: 5, status: 'CLOSED' });
    await expect(service.close(5, true, user)).rejects.toThrow('đã đóng');
    expect(sessions.close).not.toHaveBeenCalled();
  });

  it('khách chưa rời: không đụng tới phiên (A2)', async () => {
    const { service, sessions } = setup();
    await expect(service.close(5, false, user)).rejects.toThrow(BadRequestException);
    expect(sessions.lockById).not.toHaveBeenCalled();
  });

  it('phiên không tồn tại: 404', async () => {
    const { service } = setup(null);
    await expect(service.close(99, true, user)).rejects.toThrow(NotFoundException);
  });

  it('phiên mở nhầm, không có món tính tiền: đóng bình thường, bàn sang Chờ dọn (BR-E16)', async () => {
    const { service, sessions, tables } = setup({ id: 5, status: 'SERVING' });
    sessions.hasChargeableLines.mockResolvedValue(false);
    await expect(service.close(5, true, user)).resolves.toEqual({ sessionId: 5, tableIds: [1, 2] });
    expect(sessions.close).toHaveBeenCalledWith(5, now, tx);
    expect(tables.release).toHaveBeenCalledWith([1, 2], tx);
  });

  it('đã lập hóa đơn rồi miễn hết món: xóa hóa đơn Mở và ghi nhật ký (BR-E16)', async () => {
    const { service, sessions, billed, audit } = setup({ id: 5, status: 'AWAITING_PAYMENT' });
    sessions.hasChargeableLines.mockResolvedValue(false);
    billed.discardUnpaid.mockResolvedValue([{ id: 9, code: 'HD5-1', lines: [{ orderLineId: 3, quantity: 2 }] }]);
    await service.close(5, true, user);
    expect(billed.discardUnpaid).toHaveBeenCalledWith(5, tx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'INVOICE_DISCARDED', actorId: 7, target: 'invoice:9', before: { code: 'HD5-1', lines: [{ orderLineId: 3, quantity: 2 }] } }),
      tx,
    );
    expect(sessions.close).toHaveBeenCalledWith(5, now, tx);
  });

  it('khách trả hết món nhưng chuyển khoản còn Chờ xác nhận: không đóng (BR-E11, BR-E16)', async () => {
    const { service, sessions, tables, billed } = setup({ id: 5, status: 'AWAITING_PAYMENT' });
    sessions.hasChargeableLines.mockResolvedValue(false);
    billed.hasPaymentActivity.mockResolvedValue(true);
    await expect(service.close(5, true, user)).rejects.toThrow(ConflictException);
    expect(billed.discardUnpaid).not.toHaveBeenCalled();
    expect(billed.hasPaymentActivity).toHaveBeenCalledWith(5, tx);
    expect(sessions.close).not.toHaveBeenCalled();
    expect(tables.release).not.toHaveBeenCalled();
  });

  it('chưa nhận ca: từ chối, không khóa phiên (BR-F01)', async () => {
    const { service, sessions, shift } = setup();
    shift.require.mockRejectedValue(new Error('Chưa nhận ca'));
    await expect(service.close(5, true, user)).rejects.toThrow('Chưa nhận ca');
    expect(sessions.lockById).not.toHaveBeenCalled();
  });
});

describe('SessionClosingService.markTableCleaned (UC-F05)', () => {
  it('bàn Chờ dọn về Trống và nhật ký ghi người xác nhận (BR-F10)', async () => {
    const { service, tables, audit } = setup();
    await service.markTableCleaned(9, user);
    expect(tables.markCleaned).toHaveBeenCalledWith([9], tx);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TABLE_CLEANED', actorId: 7, target: 'table:9' }),
      tx,
    );
  });

  it('bàn không còn Chờ dọn: từ chối, không ghi nhật ký (A1)', async () => {
    const { service, tables, audit } = setup();
    tables.markCleaned.mockRejectedValue(new ConflictException('Bàn A01 đang Có khách'));
    await expect(service.markTableCleaned(1, user)).rejects.toThrow(ConflictException);
    expect(audit.record).not.toHaveBeenCalled();
  });
});
