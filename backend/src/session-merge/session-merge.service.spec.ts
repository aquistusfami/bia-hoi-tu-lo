import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import type { ClockService } from '../common/clock.service.js';
import type { CurrentShift } from '../common/current-shift.js';
import type { DomainEventBus } from '../common/domain-event.bus.js';
import type { PrismaService } from '../common/prisma.service.js';
import type { InvoiceMergeService } from '../payment/invoice-merge.service.js';
import type { SessionGroupService } from '../session/session-group.service.js';
import { SessionMergeService } from './session-merge.service.js';

const user: AuthUser = { id: 3, username: 'thungan01', fullName: 'Thu ngân', role: 'THU_NGAN' };
const tx = {};
const now = new Date('2026-12-11T19:00:00Z');
const input = { mergeSessionId: 9, customersConfirmed: true };

function setup(
  intoStatus = 'AWAITING_PAYMENT',
  mergedStatus = 'SERVING',
  unpaid = false,
) {
  const prisma = { $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => fn(tx)) };
  const groups = {
    lockForMerge: vi.fn().mockResolvedValue([
      { id: 5, status: intoStatus },
      { id: 9, status: mergedStatus },
    ]),
    mergeInto: vi.fn().mockResolvedValue({
      movedTableIds: [11],
      movedTableCodes: ['A11'],
      intoTableIdsBefore: [10],
      intoTableIds: [10, 11],
      intoTableCodes: ['A10', 'A11'],
      orderCount: 2,
      movedGuestCount: 3,
      guestCount: 7,
    }),
    setStatus: vi.fn().mockResolvedValue(undefined),
    findSession: vi.fn().mockResolvedValue({ id: 9, status: 'SERVING' }),
    orderCount: vi.fn().mockResolvedValue(3),
  };
  const invoices = {
    assertMergeable: vi.fn().mockResolvedValue(undefined),
    moveBySession: vi.fn().mockResolvedValue({
      invoiceCount: 1,
      invoiceCodes: ['HD9N1'],
      paidAmount: 150_000,
    }),
    hasUnpaidLines: vi.fn().mockResolvedValue(unpaid),
    paidAmount: vi.fn().mockResolvedValue(150_000),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const events = { publish: vi.fn() };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 3, supervisorId: 1 }) };
  const service = new SessionMergeService(
    prisma as unknown as PrismaService,
    groups as unknown as SessionGroupService,
    invoices as unknown as InvoiceMergeService,
    audit as unknown as AuditService,
    { now: () => now } as unknown as ClockService,
    events as unknown as DomainEventBus,
    shift as unknown as CurrentShift,
  );
  return { service, prisma, groups, invoices, audit, events, shift };
}

describe('SessionMergeService.merge (UC-D02 A1, BR-D05)', () => {
  it('gộp phiên: chuyển order/hóa đơn/bàn sang phiên còn lại, đóng phiên bị gộp, ghi nhật ký cả hai (BR-D05)', async () => {
    const { service, groups, invoices, audit } = setup();
    const result = await service.merge(5, input, user, 'quay-01');

    expect(groups.lockForMerge).toHaveBeenCalledWith([5, 9], tx);
    expect(invoices.assertMergeable).toHaveBeenCalledWith([5, 9], tx);
    expect(groups.mergeInto).toHaveBeenCalledWith(9, 5, now, tx);
    expect(invoices.moveBySession).toHaveBeenCalledWith(9, 5, tx);
    expect(audit.record).toHaveBeenCalledTimes(2);
    expect(audit.record).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        action: 'SESSION_MERGED',
        target: 'session:5',
        before: { status: 'AWAITING_PAYMENT', tableIds: [10], guestCount: 4 },
        after: expect.objectContaining({ tableIds: [10, 11], guestCount: 7, mergedSessionId: 9 }),
      }),
      tx,
    );
    expect(audit.record).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        action: 'SESSION_MERGED',
        target: 'session:9',
        after: { status: 'CLOSED', closeReason: 'MERGED', mergedInto: 5 },
      }),
      tx,
    );
    expect(result).toEqual({
      sessionId: 5,
      mergedSessionId: 9,
      status: 'AWAITING_PAYMENT',
      orderCount: 2,
      invoiceCount: 1,
      invoiceCodes: ['HD9N1'],
      paidAmount: 150_000,
      tableCodes: ['A10', 'A11'],
    });
  });

  it('báo vị trí mới của dòng chưa phục vụ cho bếp/quầy sau khi commit (BR-D02)', async () => {
    const { service, events } = setup();
    await service.merge(5, input, user);

    expect(events.publish).toHaveBeenCalledWith('session.table_changed', {
      sessionId: 5,
      fromTableIds: [],
      toTableIds: [10, 11],
      toTableCodes: ['A10', 'A11'],
      mergedSessionId: input.mergeSessionId,
      changedAt: now,
    });
  });

  it('phiên còn lại Đã thanh toán nhận order chưa trả: quay lại Đang phục vụ (BR-E14, BR-B01)', async () => {
    const { service, groups } = setup('PAID', 'SERVING', true);
    const result = await service.merge(5, input, user);

    expect(groups.setStatus).toHaveBeenCalledWith(5, 'SERVING', tx);
    expect(result.status).toBe('SERVING');
  });

  it('phiên còn lại Đã thanh toán và mọi dòng đã trả: giữ Đã thanh toán (BR-E14)', async () => {
    const { service, groups } = setup('PAID', 'PAID', false);
    const result = await service.merge(5, input, user);

    expect(groups.setStatus).not.toHaveBeenCalled();
    expect(result.status).toBe('PAID');
  });

  it('thiếu xác nhận của đại diện hai nhóm: từ chối trước khi mở giao dịch (BR-D04, A4)', async () => {
    const { service, prisma } = setup();
    await expect(
      service.merge(5, { ...input, customersConfirmed: false }, user),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('phiên bị gộp trùng phiên còn lại: từ chối', async () => {
    const { service, prisma } = setup();
    await expect(service.merge(5, { ...input, mergeSessionId: 5 }, user)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('một phiên đã đóng: từ chối, không chuyển dữ liệu (A5)', async () => {
    const { service, groups, invoices, events } = setup('AWAITING_PAYMENT', 'CLOSED');
    await expect(service.merge(5, input, user)).rejects.toThrow(ConflictException);
    expect(invoices.assertMergeable).not.toHaveBeenCalled();
    expect(groups.mergeInto).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('phiên còn hóa đơn thanh toán dở: từ chối, không chuyển dữ liệu (BR-D06, A3)', async () => {
    const { service, invoices, groups, audit, events } = setup();
    invoices.assertMergeable.mockRejectedValue(new ConflictException('thanh toán dở'));

    await expect(service.merge(5, input, user)).rejects.toThrow(ConflictException);
    expect(groups.mergeInto).not.toHaveBeenCalled();
    expect(invoices.moveBySession).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('một phiên không tồn tại: 404', async () => {
    const { service, groups } = setup();
    groups.lockForMerge.mockResolvedValue([{ id: 5, status: 'SERVING' }]);
    await expect(service.merge(5, input, user)).rejects.toThrow(NotFoundException);
  });

  it('chưa nhận ca: từ chối, không chuyển dữ liệu (BR-F01)', async () => {
    const { service, shift, groups } = setup();
    shift.require.mockRejectedValue(new Error('Chưa nhận ca'));
    await expect(service.merge(5, input, user)).rejects.toThrow('Chưa nhận ca');
    expect(groups.mergeInto).not.toHaveBeenCalled();
  });
});

describe('SessionMergeService.preview (UC-D02 A1 bước 3)', () => {
  it('trả số order và số đã trả sẽ chuyển từ phiên bị gộp', async () => {
    const { service } = setup();
    await expect(service.preview(9)).resolves.toEqual({
      sessionId: 9,
      status: 'SERVING',
      orderCount: 3,
      paidAmount: 150_000,
    });
  });

  it('phiên không tồn tại: 404', async () => {
    const { service, groups } = setup();
    groups.findSession.mockResolvedValue(null);
    await expect(service.preview(99)).rejects.toThrow(NotFoundException);
  });
});
