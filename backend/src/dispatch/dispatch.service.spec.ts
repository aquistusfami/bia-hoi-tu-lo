import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DomainEventBus } from '../common/domain-event.bus.js';
import { DispatchService } from './dispatch.service.js';

describe('DispatchService (UC-B02, UC-B03, BR-B05, BR-B06, BR-B09, BR-B10)', () => {
  const kitchenUser: AuthUser = { id: 2, username: 'bep01', fullName: 'Bếp 01', role: 'BEP' };
  const barUser: AuthUser = { id: 3, username: 'quaybia01', fullName: 'Quầy bia 01', role: 'QUAY_BIA' };
  const now = new Date('2026-12-08T18:20:00Z');

  const tx = {};
  let tickets: {
    upsertTicket: ReturnType<typeof vi.fn>;
    findByOrderAndStation: ReturnType<typeof vi.fn>;
    incrementPrintCount: ReturnType<typeof vi.fn>;
  };
  let orderLines: {
    findByIds: ReturnType<typeof vi.fn>;
    findSubmittedLinesMissingPrepTicket: ReturnType<typeof vi.fn>;
    attachPrepTicket: ReturnType<typeof vi.fn>;
    findStationReadyLines: ReturnType<typeof vi.fn>;
    findByStation: ReturnType<typeof vi.fn>;
    applyStationStatus: ReturnType<typeof vi.fn>;
    findSentNotStartedByMenuItem: ReturnType<typeof vi.fn>;
    findOverdueLines: ReturnType<typeof vi.fn>;
  };
  let catalog: { findMenuItem: ReturnType<typeof vi.fn>; setAvailability: ReturnType<typeof vi.fn> };
  let audit: { record: ReturnType<typeof vi.fn> };
  let realtime: {
    notifyStation: ReturnType<typeof vi.fn>;
    notifyQr: ReturnType<typeof vi.fn>;
    emitToRooms: ReturnType<typeof vi.fn>;
    notifyAllStaff: ReturnType<typeof vi.fn>;
    notifyRole: ReturnType<typeof vi.fn>;
  };
  let currentShift: { require: ReturnType<typeof vi.fn> };
  let bus: DomainEventBus;
  let service: DispatchService;

  beforeEach(() => {
    let ticketSeq = 1;
    tickets = {
      upsertTicket: vi.fn(async (orderId, station) => ({ id: ticketSeq++, orderId, station, printCount: 1 })),
      findByOrderAndStation: vi.fn(),
      incrementPrintCount: vi.fn(async (id) => ({ id, printCount: 2 })),
    };
    orderLines = {
      findByIds: vi.fn(),
      findSubmittedLinesMissingPrepTicket: vi.fn().mockResolvedValue([]),
      attachPrepTicket: vi.fn(async (lineIds: number[]) => ({ count: lineIds.length })),
      findStationReadyLines: vi.fn(),
      findByStation: vi.fn().mockResolvedValue([]),
      applyStationStatus: vi.fn(),
      findSentNotStartedByMenuItem: vi.fn().mockResolvedValue([]),
      findOverdueLines: vi.fn().mockResolvedValue([]),
    };
    catalog = {
      findMenuItem: vi.fn(),
      setAvailability: vi.fn(async (id, soldOut) => ({ id, name: 'Cá trắm nướng', station: 'KITCHEN', soldOut })),
    };
    audit = { record: vi.fn() };
    realtime = {
      notifyStation: vi.fn(),
      notifyQr: vi.fn(),
      emitToRooms: vi.fn(),
      notifyAllStaff: vi.fn(),
      notifyRole: vi.fn(),
    };
    currentShift = { require: vi.fn().mockResolvedValue({}) };
    bus = new DomainEventBus();
    const prisma = { $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(tx)) };
    const params = { get: vi.fn().mockResolvedValue({ minutes: 15 }) };

    service = new DispatchService(
      prisma as never,
      tickets as never,
      orderLines as never,
      catalog as never,
      audit as never,
      { now: () => now } as never,
      params as never,
      bus,
      realtime as never,
      currentShift as never,
    );
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  describe('BR-B08: báo xong nhầm', () => {
    const line = {
      id: 11, orderId: 50, qtyOrdered: 5, qtyPrepared: 3, qtyCancelled: 0, qtyServed: 1,
      status: 'IN_PROGRESS', readyAt: now, note: null,
      saleUnit: { name: 'đĩa', menuItem: { name: 'Lạc rang', station: 'KITCHEN' } },
      order: { sessionId: 9, session: {
        assignedStaffId: 7, qrToken: 'qr', tables: [{ table: { code: 'A01', areaId: 4 } }],
      } },
    };
    beforeEach(() => {
      orderLines.findByIds.mockResolvedValue([line]);
      orderLines.applyStationStatus.mockResolvedValue({ ...line, before: { status: 'READY', qtyPrepared: 5 } });
    });

    it('chỉ xem và sửa món của trạm mình', async () => {
      await expect(service.getStationReadyLines('KITCHEN', barUser)).rejects.toThrow(ForbiddenException);
      await expect(service.updateLineStatus(11, 'UNDO_READY', 2, barUser)).rejects.toThrow(ForbiddenException);
      expect(orderLines.applyStationStatus).not.toHaveBeenCalled();
      orderLines.findStationReadyLines.mockResolvedValue([line]);
      expect(await service.getStationReadyLines('KITCHEN', kitchenUser)).toEqual([{
        lineId: 11, tableCodes: ['A01'], menuItemName: 'Lạc rang', saleUnitName: 'đĩa',
        note: null, undoableQty: 2, qtyPrepared: 3, readyAt: now,
      }]);
    });

    it('kiểm ca, sửa và ghi nhật ký cùng giao dịch, chỉ báo phục vụ một lần', async () => {
      const payload = await service.updateLineStatus(11, 'UNDO_READY', 2, kitchenUser, 'Máy bếp', 5);
      expect(currentShift.require).toHaveBeenCalledWith(2, tx);
      expect(orderLines.applyStationStatus).toHaveBeenCalledWith(11, 'UNDO_READY', 2, tx, 5);
      expect(audit.record).toHaveBeenCalledWith({
        action: 'READY_UNDONE', actorId: 2, device: 'Máy bếp', target: 'order_line:11', reason: 'Báo xong nhầm',
        before: { status: 'READY', qtyPrepared: 5 },
        after: { status: 'IN_PROGRESS', qtyPrepared: 3, quantity: 2 },
      }, tx);
      expect(currentShift.require.mock.calls[0][1]).toBe(tx);
      expect(orderLines.applyStationStatus.mock.calls[0][3]).toBe(tx);
      expect(audit.record.mock.calls[0][1]).toBe(tx);
      expect(realtime.notifyStation).toHaveBeenCalledWith('KITCHEN', 'line.status_changed', payload);
      expect(realtime.notifyQr).toHaveBeenCalledWith('qr', 'line.status_changed', expect.objectContaining({ qtyPrepared: 3 }));
      expect(realtime.emitToRooms.mock.calls).toEqual([[['user:7', 'area:4', 'session:9'], 'line.ready_undone', { ...payload, qtyLeft: 2 }]]);
    });

    it('không phát sự kiện khi ghi nhật ký thất bại', async () => {
      audit.record.mockRejectedValue(new Error('Lỗi nhật ký'));
      await expect(service.updateLineStatus(11, 'UNDO_READY', 2, kitchenUser)).rejects.toThrow('Lỗi nhật ký');
      expect(realtime.notifyStation).not.toHaveBeenCalled();
      expect(realtime.notifyQr).not.toHaveBeenCalled();
      expect(realtime.emitToRooms).not.toHaveBeenCalled();
    });
  });

  it('phân luồng OrderSent thành phiếu riêng cho Bếp và Quầy bia và đẩy WebSocket (BR-B05, NFR01)', async () => {
    orderLines.findByIds.mockResolvedValue([
      {
        id: 11,
        orderId: 50,
        qtyOrdered: 2,
        note: null,
        status: 'SENT',
        order: { sentBy: { fullName: 'Phục vụ 01' }, session: { tables: [{ table: { code: 'A01' } }] } },
        saleUnit: { name: 'đĩa', menuItem: { name: 'Lạc rang', station: 'KITCHEN' } },
      },
      {
        id: 12,
        orderId: 50,
        qtyOrdered: 4,
        note: 'ít bọt',
        status: 'SENT',
        order: { sentBy: { fullName: 'Phục vụ 01' }, session: { tables: [{ table: { code: 'A01' } }] } },
        saleUnit: { name: 'cốc', menuItem: { name: 'Bia hơi', station: 'BAR' } },
      },
    ]);

    await service.onOrderSent({
      orderId: 50,
      sessionId: 10,
      tableIds: [1],
      areaIds: [1],
      lineIds: [11, 12],
      sentAt: now,
      sentById: 1,
    });

    expect(tickets.upsertTicket).toHaveBeenCalledTimes(2);
    expect(orderLines.attachPrepTicket).toHaveBeenCalledWith([11], 1, {});
    expect(orderLines.attachPrepTicket).toHaveBeenCalledWith([12], 2, {});
    expect(realtime.notifyStation).toHaveBeenCalledWith('KITCHEN', 'order.sent', expect.objectContaining({ ticketId: 1 }));
    expect(realtime.notifyStation).toHaveBeenCalledWith('BAR', 'order.sent', expect.objectContaining({ ticketId: 2 }));
  });

  it('chặn nhân viên Bếp thao tác trên trạm Quầy bia và ngược lại (BR-G01)', async () => {
    await expect(service.getStationTickets('BAR', kitchenUser)).rejects.toThrow(ForbiddenException);
    catalog.findMenuItem.mockResolvedValue({ id: 5, name: 'Lạc rang', station: 'KITCHEN', soldOut: false });
    await expect(service.setMenuAvailability(5, true, barUser)).rejects.toThrow(ForbiddenException);
  });

  it('báo hết món cập nhật thực đơn real-time và cảnh báo phục vụ các dòng Đã gửi chưa làm (BR-B03, BR-B10)', async () => {
    catalog.findMenuItem.mockResolvedValue({ id: 5, name: 'Cá trắm nướng', station: 'KITCHEN', soldOut: false });
    orderLines.findSentNotStartedByMenuItem.mockResolvedValue([
      {
        id: 88,
        orderId: 52,
        qtyOrdered: 1,
        qtyCancelled: 0,
        saleUnit: { name: 'đĩa' },
        order: {
          sessionId: 10,
          session: { assignedStaffId: 1, tables: [{ table: { areaId: 2, code: 'A02' } }] },
        },
      },
    ]);

    const res = await service.setMenuAvailability(5, true, kitchenUser);
    expect(res.affectedLines).toHaveLength(1);
    expect(realtime.notifyAllStaff).toHaveBeenCalledWith(
      'menu.availability_changed',
      expect.objectContaining({ menuItemId: 5, soldOut: true }),
    );
    expect(realtime.emitToRooms).toHaveBeenCalledWith(
      ['user:1', 'area:2'],
      'menu.sold_out_impacted',
      expect.objectContaining({ lineId: 88 }),
    );
  });

  it('bếp báo xong thì báo người phụ trách, khu vực và màn đang mở bàn đó (BR-B09)', async () => {
    const line = {
      id: 88,
      orderId: 52,
      status: 'READY',
      qtyOrdered: 2,
      qtyPrepared: 2,
      qtyCancelled: 0,
      readyAt: new Date('2026-12-08T18:00:00Z'),
      saleUnit: { name: 'đĩa', menuItem: { name: 'Lạc rang', station: 'KITCHEN' } },
      order: {
        sessionId: 10,
        session: { assignedStaffId: 1, qrToken: 'qr', tables: [{ table: { areaId: 2, code: 'A02' } }] },
      },
    };
    orderLines.findByIds.mockResolvedValue([line]);
    orderLines.applyStationStatus.mockResolvedValue(line);

    await service.updateLineStatus(88, 'READY', 2, kitchenUser);
    expect(realtime.emitToRooms).toHaveBeenCalledWith(
      ['user:1', 'area:2', 'session:10'],
      'line.ready',
      expect.objectContaining({ lineId: 88, qtyPrepared: 2 }),
    );
  });

  it('quét món chờ quá P06 báo chậm cho Quản ca đúng một lần cho mỗi dòng (BR-B09, P06)', async () => {
    orderLines.findOverdueLines.mockResolvedValue([
      {
        id: 91,
        orderId: 60,
        createdAt: new Date('2026-12-08T18:00:00Z'),
        order: {
          sessionId: 10,
          sentAt: new Date('2026-12-08T18:00:00Z'),
          session: { tables: [{ table: { code: 'A01' } }] },
        },
        saleUnit: { menuItem: { name: 'Gà rang muối', station: 'KITCHEN' } },
      },
    ]);

    expect(await service.scanOverdueLines()).toBe(1);
    expect(realtime.notifyRole).toHaveBeenCalledWith(
      'QUAN_CA',
      'dispatch.overdue',
      expect.objectContaining({ lineId: 91, waitingMinutes: 20, thresholdMinutes: 15 }),
    );
    // Quét lần sau khi dòng vẫn đang trễ không spam lại
    expect(await service.scanOverdueLines()).toBe(0);
    // Quản ca đăng nhập sau lúc báo vẫn lấy được danh sách
    expect(await service.getOverdueLines()).toEqual([expect.objectContaining({ lineId: 91, tableCodes: ['A01'] })]);
  });

  it('in lại phiếu bếp/quầy tăng printCount, không tạo order mới (BR-B06, UC-B01 A8)', async () => {
    tickets.findByOrderAndStation.mockResolvedValue({
      id: 7,
      orderId: 50,
      station: 'KITCHEN',
      order: { sentAt: now, sentBy: { fullName: 'Phục vụ 01' }, session: { tables: [{ table: { code: 'A01' } }] } },
      lines: [{ id: 11, qtyOrdered: 2, note: null, saleUnit: { menuItem: { name: 'Lạc rang' } } }],
    });

    const out = await service.reprintTicket(50, 'KITCHEN', kitchenUser);
    expect(out.reprint).toBe(true);
    expect(out.printCount).toBe(2);
  });

  it('hết ca thì không in lại được phiếu, không tăng printCount (BR-F01, #122)', async () => {
    currentShift.require.mockRejectedValue(new ForbiddenException('Bạn chưa nhận ca'));

    await expect(service.reprintTicket(50, 'KITCHEN', kitchenUser)).rejects.toThrow(ForbiddenException);
    expect(currentShift.require).toHaveBeenCalledWith(kitchenUser.id);
    expect(tickets.incrementPrintCount).not.toHaveBeenCalled();
  });

  describe('đối soát phiếu bị thiếu sau crash/lỗi sự kiện (BR-B05, BR-B06)', () => {
    const originalSentAt = new Date('2026-12-08T18:05:00Z');
    const makeMissingLine = (overrides: {
      id: number;
      orderId: number;
      sessionId?: number;
      station: 'KITCHEN' | 'BAR';
      sentAt?: Date;
      prepTicketId?: number | null;
      menuItemName?: string;
    }) => ({
      id: overrides.id,
      orderId: overrides.orderId,
      prepTicketId: overrides.prepTicketId ?? null,
      qtyOrdered: 2,
      note: null,
      status: 'SENT' as const,
      createdAt: overrides.sentAt ?? originalSentAt,
      order: {
        sessionId: overrides.sessionId ?? 10,
        sentAt: overrides.sentAt ?? originalSentAt,
        sentBy: { fullName: 'Phục vụ 01' },
        session: { tables: [{ table: { code: 'A01' } }] },
      },
      saleUnit: {
        name: overrides.station === 'BAR' ? 'cốc' : 'đĩa',
        menuItem: { name: overrides.menuItemName ?? 'Món mẫu', station: overrides.station },
      },
    });

    it('khôi phục phiếu theo từng order/trạm với đúng sentAt gốc và đẩy WebSocket', async () => {
      const earlier = new Date('2026-12-08T18:01:00Z');
      const later = new Date('2026-12-08T18:04:00Z');
      orderLines.findSubmittedLinesMissingPrepTicket.mockResolvedValue([
        makeMissingLine({ id: 21, orderId: 70, station: 'KITCHEN', sentAt: earlier, menuItemName: 'Lạc rang' }),
        makeMissingLine({ id: 22, orderId: 70, station: 'BAR', sentAt: earlier, menuItemName: 'Bia hơi' }),
        makeMissingLine({ id: 23, orderId: 71, sessionId: 11, station: 'KITCHEN', sentAt: later, menuItemName: 'Đậu rán' }),
      ]);

      const recovered = await service.reconcilePendingTickets();

      expect(recovered).toBe(3);
      expect(tickets.upsertTicket).toHaveBeenNthCalledWith(1, 70, 'KITCHEN', earlier, {});
      expect(tickets.upsertTicket).toHaveBeenNthCalledWith(2, 70, 'BAR', earlier, {});
      expect(tickets.upsertTicket).toHaveBeenNthCalledWith(3, 71, 'KITCHEN', later, {});
      expect(orderLines.attachPrepTicket).toHaveBeenCalledWith([21], 1, {});
      expect(orderLines.attachPrepTicket).toHaveBeenCalledWith([22], 2, {});
      expect(orderLines.attachPrepTicket).toHaveBeenCalledWith([23], 3, {});
      expect(realtime.notifyStation).toHaveBeenCalledWith(
        'KITCHEN',
        'order.sent',
        expect.objectContaining({ orderId: 70, ticketId: 1, sentAt: earlier.toISOString() }),
      );
      expect(realtime.notifyStation).toHaveBeenCalledWith(
        'BAR',
        'order.sent',
        expect.objectContaining({ orderId: 70, ticketId: 2, sentAt: earlier.toISOString() }),
      );
      expect(realtime.notifyStation).toHaveBeenCalledWith(
        'KITCHEN',
        'order.sent',
        expect.objectContaining({ orderId: 71, sessionId: 11, ticketId: 3, sentAt: later.toISOString() }),
      );
    });

    it('không phát thông báo trùng khi dòng đã được gắn phiếu trước đó (idempotent)', async () => {
      orderLines.findSubmittedLinesMissingPrepTicket.mockResolvedValue([
        makeMissingLine({ id: 31, orderId: 80, station: 'KITCHEN' }),
      ]);
      orderLines.attachPrepTicket.mockResolvedValueOnce({ count: 0 });

      expect(await service.reconcilePendingTickets()).toBe(0);
      expect(realtime.notifyStation).not.toHaveBeenCalled();

      // Sự kiện order.sent đến muộn sau khi dòng đã có prepTicketId cũng bị bỏ qua
      orderLines.findByIds.mockResolvedValue([
        makeMissingLine({ id: 31, orderId: 80, station: 'KITCHEN', prepTicketId: 9 }),
      ]);
      await service.onOrderSent({
        orderId: 80,
        sessionId: 10,
        tableIds: [1],
        areaIds: [1],
        lineIds: [31],
        sentAt: originalSentAt,
        sentById: 1,
      });
      expect(tickets.upsertTicket).toHaveBeenCalledTimes(1);
      expect(realtime.notifyStation).not.toHaveBeenCalled();
    });

    it('tránh race giữa onOrderSent và reconcilePendingTickets chạy đồng thời trên cùng order', async () => {
      let releaseUpsert!: () => void;
      const upsertGate = new Promise<void>((resolve) => {
        releaseUpsert = resolve;
      });
      tickets.upsertTicket.mockImplementationOnce(async (orderId, station) => {
        await upsertGate;
        return { id: 101, orderId, station, printCount: 1 };
      });

      const line = makeMissingLine({ id: 41, orderId: 90, station: 'KITCHEN' });
      orderLines.findByIds.mockResolvedValue([line]);
      orderLines.findSubmittedLinesMissingPrepTicket.mockResolvedValue([line]);

      const eventRun = service.onOrderSent({
        orderId: 90,
        sessionId: 10,
        tableIds: [1],
        areaIds: [1],
        lineIds: [41],
        sentAt: originalSentAt,
        sentById: 1,
      });
      // Đợi onOrderSent vào tới upsertTicket
      await Promise.resolve();
      await Promise.resolve();

      const reconcileRun = service.reconcilePendingTickets();
      releaseUpsert();

      const [, recovered] = await Promise.all([eventRun, reconcileRun]);
      expect(recovered).toBe(0);
      expect(tickets.upsertTicket).toHaveBeenCalledTimes(1);
      expect(realtime.notifyStation).toHaveBeenCalledTimes(1);
    });

    it('lỗi ở một order không chặn đối soát order khác và cho phép thử lại vòng sau', async () => {
      const lineFail = makeMissingLine({ id: 51, orderId: 95, station: 'KITCHEN' });
      const lineOk = makeMissingLine({ id: 52, orderId: 96, station: 'BAR' });
      orderLines.findSubmittedLinesMissingPrepTicket.mockResolvedValue([lineFail, lineOk]);
      tickets.upsertTicket.mockRejectedValueOnce(new Error('DB transient error'));

      expect(await service.reconcilePendingTickets()).toBe(1);
      expect(realtime.notifyStation).toHaveBeenCalledTimes(1);
      expect(realtime.notifyStation).toHaveBeenCalledWith(
        'BAR',
        'order.sent',
        expect.objectContaining({ orderId: 96 }),
      );

      // Lần quét sau chỉ còn order 95 bị lỗi trước đó -> phục hồi thành công
      orderLines.findSubmittedLinesMissingPrepTicket.mockResolvedValue([lineFail]);
      expect(await service.reconcilePendingTickets()).toBe(1);
      expect(realtime.notifyStation).toHaveBeenCalledWith(
        'KITCHEN',
        'order.sent',
        expect.objectContaining({ orderId: 95 }),
      );
    });

    it('chạy đối soát khi khởi động module và trong vòng quét định kỳ sẵn có', async () => {
      vi.useFakeTimers();
      try {
        orderLines.findSubmittedLinesMissingPrepTicket
          .mockResolvedValueOnce([makeMissingLine({ id: 61, orderId: 97, station: 'KITCHEN' })])
          .mockResolvedValueOnce([makeMissingLine({ id: 62, orderId: 98, station: 'BAR' })]);

        service.onModuleInit();
        await vi.advanceTimersByTimeAsync(0);
        expect(realtime.notifyStation).toHaveBeenCalledWith(
          'KITCHEN',
          'order.sent',
          expect.objectContaining({ orderId: 97 }),
        );

        await vi.advanceTimersByTimeAsync(60_000);
        expect(realtime.notifyStation).toHaveBeenCalledWith(
          'BAR',
          'order.sent',
          expect.objectContaining({ orderId: 98 }),
        );
      } finally {
        service.onModuleDestroy();
        vi.useRealTimers();
      }
    });
  });
});
