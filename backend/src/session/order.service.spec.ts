import { BadRequestException, ConflictException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { OrderService } from './order.service.js';

describe('OrderService (UC-B01, BR-B01..B07, BR-E05, BR-G09)', () => {
  const waiter1: AuthUser = { id: 1, username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
  const now = new Date('2026-12-08T18:00:00Z');

  let sessions: {
    findById: ReturnType<typeof vi.fn>;
    findByIdForUpdate: ReturnType<typeof vi.fn>;
    applyOrderSentUpdate: ReturnType<typeof vi.fn>;
    findOpenByStaffAndAreas: ReturnType<typeof vi.fn>;
  };
  let orders: {
    findByRequestKey: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findSessionOrders: ReturnType<typeof vi.fn>;
    findDraftOrder: ReturnType<typeof vi.fn>;
    createDraftOrder: ReturnType<typeof vi.fn>;
    addDraftLine: ReturnType<typeof vi.fn>;
    findLineWithOrderForUpdate: ReturnType<typeof vi.fn>;
    deleteDraftLine: ReturnType<typeof vi.fn>;
    submitExistingDraft: ReturnType<typeof vi.fn>;
    createAndSubmitOrder: ReturnType<typeof vi.fn>;
  };
  let catalog: { getSaleUnitForOrder: ReturnType<typeof vi.fn> };
  let events: { publish: ReturnType<typeof vi.fn> };
  let realtime: { emitToRooms: ReturnType<typeof vi.fn>; notifyQr: ReturnType<typeof vi.fn> };
  let service: OrderService;

  const openSession = {
    id: 10,
    status: 'SERVING',
    qrToken: 'qr-abc',
    lineVersion: 1,
    tables: [{ table: { id: 1, code: 'A01', areaId: 1 } }],
  };

  beforeEach(() => {
    sessions = {
      findById: vi.fn().mockResolvedValue(openSession),
      findByIdForUpdate: vi.fn().mockResolvedValue(openSession),
      applyOrderSentUpdate: vi.fn(async (_id, _ret) => ({ ...openSession, status: 'SERVING', lineVersion: 2 })),
      findOpenByStaffAndAreas: vi.fn().mockResolvedValue([]),
    };
    orders = {
      findByRequestKey: vi.fn().mockResolvedValue(null),
      findById: vi.fn(),
      findSessionOrders: vi.fn().mockResolvedValue([]),
      findDraftOrder: vi.fn().mockResolvedValue(null),
      createDraftOrder: vi.fn(async (sessionId, createdById) => ({ id: 50, sessionId, createdById, sentAt: null, lines: [] })),
      addDraftLine: vi.fn(async (orderId, data) => ({ id: 100, orderId, status: 'NOT_SENT', ...data })),
      findLineWithOrderForUpdate: vi.fn(),
      deleteDraftLine: vi.fn(),
      submitExistingDraft: vi.fn(),
      createAndSubmitOrder: vi.fn(async (data) => ({
        id: 51,
        sessionId: data.sessionId,
        sentAt: data.sentAt,
        requestKey: data.requestKey,
        lines: data.lines.map((l: Record<string, unknown>, i: number) => ({
          id: 200 + i,
          status: 'SENT',
          ...l,
          saleUnit: { name: 'cốc', menuItem: { name: 'Bia hơi' } },
        })),
      })),
    };
    catalog = {
      getSaleUnitForOrder: vi.fn().mockResolvedValue({
        id: 5,
        price: 15000,
        menuItem: { id: 1, name: 'Bia hơi', active: true, soldOut: false },
      }),
    };
    events = { publish: vi.fn() };
    realtime = { emitToRooms: vi.fn(), notifyQr: vi.fn() };
    const prisma = { $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({})) };

    service = new OrderService(
      prisma as never,
      sessions as never,
      orders as never,
      catalog as never,
      { now: () => now } as never,
      events as never,
      realtime as never,
      {
        require: vi.fn().mockResolvedValue({}),
        findOpen: vi.fn().mockResolvedValue({ areaIds: [1] }),
      } as never,
    );
  });

  it('A9: từ chối gửi order khi chưa xác nhận đã đọc lại (BR-B04)', async () => {
    await expect(
      service.submitOrder(10, { confirmedReadBack: false, requestKey: 'k1', lines: [{ saleUnitId: 5, qtyOrdered: 2 }] }, waiter1),
    ).rejects.toThrow(BadRequestException);
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('liệt kê phiên đang mở theo nhân viên và khu vực ca', async () => {
    sessions.findOpenByStaffAndAreas.mockResolvedValue([openSession]);

    const result = await service.getOpenSessionsForStaff(waiter1);

    expect(sessions.findOpenByStaffAndAreas).toHaveBeenCalledWith(1, [1]);
    expect(result).toEqual([
      {
        id: 10,
        status: 'SERVING',
        tables: [{ id: 1, code: 'A01', areaId: 1 }],
        qrToken: 'qr-abc',
      },
    ]);
  });

  it('A7: gửi lại cùng Idempotency-Key trả về order cũ và không phát sự kiện trùng (BR-B06)', async () => {
    const existingOrder = { id: 99, sessionId: 10, sentById: waiter1.id, requestKey: 'dup-key', lines: [] };
    orders.findByRequestKey.mockResolvedValue(existingOrder);

    const res = await service.submitOrder(
      10,
      { confirmedReadBack: true, requestKey: 'dup-key', lines: [{ saleUnitId: 5, qtyOrdered: 2 }] },
      waiter1,
    );

    expect(res).toEqual({ order: existingOrder, reused: true });
    expect(orders.createAndSubmitOrder).not.toHaveBeenCalled();
    expect(events.publish).not.toHaveBeenCalled();
  });

  it('BR-B06, BR-B07: mã gửi lại phải khớp phiên, người gửi và order nháp', async () => {
    orders.findByRequestKey.mockResolvedValue({ id: 99, sessionId: 10, sentById: waiter1.id });
    const input = { confirmedReadBack: true, requestKey: 'dup-key', orderId: 99 };
    await expect(service.submitOrder(11, input, waiter1)).rejects.toThrow(ConflictException);
    await expect(service.submitOrder(10, input, { ...waiter1, id: 2 })).rejects.toThrow(ConflictException);
    await expect(service.submitOrder(10, { ...input, orderId: 100 }, waiter1)).rejects.toThrow(ConflictException);
  });

  it('BR-B07: không gửi nhầm nháp của người khác khi truyền orderId', async () => {
    orders.findById.mockResolvedValue({ id: 99, sessionId: 10, createdById: 2, sentAt: null, lines: [] });
    await expect(service.submitOrder(10, { confirmedReadBack: true, requestKey: 'k', orderId: 99 }, waiter1))
      .rejects.toThrow('Không tìm thấy order nháp');
  });

  it('A5: chặn thêm/gửi món đang Hết món (BR-B03)', async () => {
    catalog.getSaleUnitForOrder.mockResolvedValue({
      id: 9,
      price: 180000,
      menuItem: { id: 9, name: 'Cá trắm nướng', active: true, soldOut: true },
    });

    await expect(service.addDraftLine(10, { saleUnitId: 9, qtyOrdered: 1 }, waiter1)).rejects.toThrow(ConflictException);
    await expect(
      service.submitOrder(10, { confirmedReadBack: true, requestKey: 'k2', lines: [{ saleUnitId: 9, qtyOrdered: 1 }] }, waiter1),
    ).rejects.toThrow(ConflictException);
  });

  it('A3/A4: chỉ đọc không đổi phiên; gửi order khi phiên AWAITING_PAYMENT/PAID đưa phiên về SERVING và tăng lineVersion (BR-B01, BR-E05)', async () => {
    sessions.findById.mockResolvedValue({ ...openSession, status: 'AWAITING_PAYMENT' });
    await service.getSessionOrders(10);
    expect(sessions.applyOrderSentUpdate).not.toHaveBeenCalled();

    sessions.findByIdForUpdate.mockResolvedValue({ ...openSession, status: 'PAID' });
    const res = await service.submitOrder(
      10,
      { confirmedReadBack: true, requestKey: 'k3', lines: [{ saleUnitId: 5, qtyOrdered: 4 }] },
      waiter1,
    );

    expect(res.reused).toBe(false);
    expect(sessions.applyOrderSentUpdate).toHaveBeenCalledWith(10, true, {});
    expect(events.publish).toHaveBeenCalledWith('order.sent', expect.objectContaining({ orderId: 51, sessionId: 10 }));
    expect(realtime.emitToRooms).toHaveBeenCalledWith(expect.arrayContaining(['role:THU_NGAN']), 'session.order_added', { sessionId: 10 });
    expect(realtime.notifyQr).toHaveBeenCalledWith('qr-abc', 'order.sent', expect.any(Object));
  });

  it('chặn gọi món khi phiên đã CLOSED (BR-B01) và chặn xóa dòng đã gửi (BR-C07)', async () => {
    sessions.findById.mockResolvedValue({ ...openSession, status: 'CLOSED' });
    await expect(service.getSessionOrders(10)).rejects.toThrow(BadRequestException);

    orders.findLineWithOrderForUpdate.mockResolvedValue({ id: 77, orderId: 51, status: 'SENT' });
    await expect(service.deleteDraftLine(77, waiter1)).rejects.toThrow(BadRequestException);
  });
});
