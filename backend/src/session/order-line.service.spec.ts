import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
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

  describe('findReadyLines: món chờ mang theo khu của ca (UC-B04, BR-F01, BR-F02, #126)', () => {
    const waiter = {
      id: 7,
      username: 'pv',
      fullName: 'PV',
      role: 'PHUC_VU' as const,
    };
    const manager = {
      id: 9,
      username: 'qc',
      fullName: 'QC',
      role: 'QUAN_CA' as const,
    };
    const withShift = (shift: unknown) => {
      const currentShift = {
        findOpen: vi.fn(),
        require: vi.fn(async () => {
          if (!shift) throw new ForbiddenException('Bạn chưa nhận ca');
          return shift;
        }),
      };
      return new OrderLineService(
        { $transaction: vi.fn() } as never,
        orders as never,
        {} as never,
        { now: () => now } as never,
        currentShift as never,
      );
    };

    it('không truyền khu: lọc theo các khu của ca', async () => {
      await withShift({
        id: 1,
        staffId: 7,
        supervisorId: 9,
        areaIds: [1, 3],
      }).findReadyLines(waiter);
      expect(orders.findReadyLines).toHaveBeenCalledWith([1, 3]);
    });

    it('khu thuộc ca: chỉ lọc khu đó', async () => {
      await withShift({
        id: 1,
        staffId: 7,
        supervisorId: 9,
        areaIds: [1, 3],
      }).findReadyLines(waiter, 3);
      expect(orders.findReadyLines).toHaveBeenCalledWith([3]);
    });

    it('khu của người khác: 403, không đọc dòng món (BR-F02)', async () => {
      await expect(
        withShift({
          id: 1,
          staffId: 7,
          supervisorId: 9,
          areaIds: [1],
        }).findReadyLines(waiter, 2),
      ).rejects.toThrow(ForbiddenException);
      expect(orders.findReadyLines).not.toHaveBeenCalled();
    });

    it('chưa nhận ca: 403 (BR-F01)', async () => {
      await expect(withShift(null).findReadyLines(waiter)).rejects.toThrow(
        ForbiddenException,
      );
      expect(orders.findReadyLines).not.toHaveBeenCalled();
    });

    it('ca không nhận khu nào: giữ cách cũ, xem mọi khu', async () => {
      await withShift({
        id: 1,
        staffId: 7,
        supervisorId: 9,
        areaIds: [],
      }).findReadyLines(waiter);
      expect(orders.findReadyLines).toHaveBeenCalledWith(undefined);
    });

    it('quản ca: không lọc theo ca', async () => {
      await withShift(null).findReadyLines(manager, 2);
      expect(orders.findReadyLines).toHaveBeenCalledWith([2]);
    });
  });
});
