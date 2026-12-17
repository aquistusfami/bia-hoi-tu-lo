import { DomainEventBus } from './domain-event.bus.js';

describe('DomainEventBus', () => {
  it('phát sự kiện tới đúng người nghe và hỗ trợ hủy đăng ký', () => {
    const bus = new DomainEventBus();
    const received: number[] = [];

    const off = bus.on('order.sent', (evt) => {
      received.push(evt.orderId);
    });

    bus.publish('order.sent', {
      orderId: 10,
      sessionId: 1,
      tableIds: [2],
      areaIds: [1],
      lineIds: [100],
      sentAt: new Date('2026-12-08T10:00:00Z'),
      sentById: 5,
    });
    expect(received).toEqual([10]);

    off();
    bus.publish('order.sent', {
      orderId: 11,
      sessionId: 1,
      tableIds: [2],
      areaIds: [1],
      lineIds: [101],
      sentAt: new Date('2026-12-08T10:01:00Z'),
      sentById: 5,
    });
    expect(received).toEqual([10]);
  });

  it('chỉ gọi những người đã đăng ký lúc bắt đầu phát sự kiện', () => {
    const bus = new DomainEventBus();
    const later = vi.fn();
    bus.on('menu.availability_changed', () => {
      bus.on('menu.availability_changed', later);
    });
    const event = { menuItemId: 3, station: 'BAR' as const, soldOut: true, changedAt: new Date() };
    bus.publish('menu.availability_changed', event);
    expect(later).not.toHaveBeenCalled();
    bus.publish('menu.availability_changed', event);
    expect(later).toHaveBeenCalledOnce();
  });

  it('cô lập lỗi đồng bộ và bất đồng bộ để không chặn các listener khác', async () => {
    const bus = new DomainEventBus();
    const ok = vi.fn();

    bus.on('menu.availability_changed', () => {
      throw new Error('boom sync');
    });
    bus.on('menu.availability_changed', async () => {
      throw new Error('boom async');
    });
    bus.on('menu.availability_changed', ok);

    bus.publish('menu.availability_changed', {
      menuItemId: 3,
      station: 'BAR',
      soldOut: true,
      changedAt: new Date('2026-12-08T10:00:00Z'),
    });

    await Promise.resolve();
    expect(ok).toHaveBeenCalledTimes(1);
  });
});
