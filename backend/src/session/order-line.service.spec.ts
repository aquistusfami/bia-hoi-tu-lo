import { BadRequestException, ConflictException } from '@nestjs/common';
import { OrderLineService } from './order-line.service.js';

describe('OrderLineService (UC-B02, UC-B04, BR-B08, BR-C01)', () => {
  const now = new Date('2026-12-08T18:10:00Z');
  let orders: {
    findLineWithOrderForUpdate: ReturnType<typeof vi.fn>;
    updateStationStatus: ReturnType<typeof vi.fn>;
    findReadyLines: ReturnType<typeof vi.fn>;
  };
  let service: OrderLineService;

  beforeEach(() => {
    orders = {
      findLineWithOrderForUpdate: vi.fn(),
      updateStationStatus: vi.fn(async (id, data) => ({ id, ...data })),
      findReadyLines: vi.fn().mockResolvedValue([]),
    };
    const prisma = { $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb({})) };
    service = new OrderLineService(
      prisma as never,
      orders as never,
      {} as never,
      { now: () => now } as never,
      { findOpen: vi.fn().mockResolvedValue(null), require: vi.fn().mockResolvedValue({}) } as never,
    );
  });

  it('chuyển Đã gửi → Đang làm và chặn nhảy lùi khi đã Sẵn sàng/Đã phục vụ (BR-B08)', async () => {
    orders.findLineWithOrderForUpdate.mockResolvedValue({
      id: 1,
      status: 'SENT',
      qtyOrdered: 5,
      qtyCancelled: 0,
      qtyPrepared: 0,
      order: { session: { status: 'SERVING' } },
    });

    await service.applyStationStatus(1, 'START');
    expect(orders.updateStationStatus).toHaveBeenCalledWith(1, { status: 'IN_PROGRESS', qtyPrepared: 0 }, {});

    orders.findLineWithOrderForUpdate.mockResolvedValue({
      id: 1,
      status: 'READY',
      qtyOrdered: 5,
      qtyCancelled: 0,
      qtyPrepared: 5,
      order: { session: { status: 'SERVING' } },
    });
    await expect(service.applyStationStatus(1, 'START')).rejects.toThrow(ConflictException);
  });

  it('A1 & A3: báo sẵn sàng từng phần giữ IN_PROGRESS, đủ số hiệu lực mới sang READY (BR-B08, BR-C01)', async () => {
    // Tổng 10, hủy 2 → hiệu lực 8. Làm xong 5 trước → giữ IN_PROGRESS, qtyPrepared = 5.
    orders.findLineWithOrderForUpdate.mockResolvedValue({
      id: 2,
      status: 'SENT',
      qtyOrdered: 10,
      qtyCancelled: 2,
      qtyPrepared: 0,
      order: { session: { status: 'SERVING' } },
    });

    await service.applyStationStatus(2, 'READY', 5);
    expect(orders.updateStationStatus).toHaveBeenCalledWith(
      2,
      { status: 'IN_PROGRESS', qtyPrepared: 5, readyAt: now },
      {},
    );

    // Làm nốt 3 → qtyPrepared = 8 == hiệu lực → READY. Vượt quá 3 sẽ bị chặn.
    orders.findLineWithOrderForUpdate.mockResolvedValue({
      id: 2,
      status: 'IN_PROGRESS',
      qtyOrdered: 10,
      qtyCancelled: 2,
      qtyPrepared: 5,
      order: { session: { status: 'SERVING' } },
    });

    await expect(service.applyStationStatus(2, 'READY', 4)).rejects.toThrow(BadRequestException);
    await service.applyStationStatus(2, 'READY', 3);
    expect(orders.updateStationStatus).toHaveBeenLastCalledWith(
      2,
      { status: 'READY', qtyPrepared: 8, readyAt: now },
      {},
    );
  });
});
