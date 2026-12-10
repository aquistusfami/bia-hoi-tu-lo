import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DomainEventBus } from '../common/domain-event.bus.js';
import { DispatchService } from './dispatch.service.js';

describe('DispatchService (UC-B02, UC-B03, BR-B05, BR-B06, BR-B09, BR-B10)', () => {
  const kitchenUser: AuthUser = { id: 2, username: 'bep01', fullName: 'Bếp 01', role: 'BEP' };
  const barUser: AuthUser = { id: 3, username: 'quaybia01', fullName: 'Quầy bia 01', role: 'QUAY_BIA' };
  const now = new Date('2026-12-08T18:20:00Z');

  let tickets: {
    upsertTicket: ReturnType<typeof vi.fn>;
    findByOrderAndStation: ReturnType<typeof vi.fn>;
    incrementPrintCount: ReturnType<typeof vi.fn>;
  };
  let orderLines: {
    findByIds: ReturnType<typeof vi.fn>;
    attachPrepTicket: ReturnType<typeof vi.fn>;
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
      attachPrepTicket: vi.fn(),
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
    bus = new DomainEventBus();
    const prisma = { $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({})) };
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
      { require: vi.fn().mockResolvedValue({}) } as never,
    );
  });

  afterEach(() => {
    service.onModuleDestroy();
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
});
