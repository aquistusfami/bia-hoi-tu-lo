import { InvoiceBilledLineGuard } from './invoice-billed-line.guard.js';
import { InvoiceRepository } from './invoice.repository.js';

// BR-E08: dòng món thuộc hóa đơn đã có giao dịch thành công không hủy, không miễn tiền được nữa.
describe('InvoiceBilledLineGuard (BR-E08)', () => {
  function setup(rows: { orderLineId: number }[]) {
    const calls: unknown[] = [];
    const db = {
      invoiceLine: {
        findMany: async (args: unknown) => {
          calls.push(args);
          return rows;
        },
      },
    };
    const guard = new InvoiceBilledLineGuard(new InvoiceRepository(db as never));
    return { guard, calls, db };
  }

  it('trả các dòng thuộc hóa đơn Trả một phần, Đã thanh toán, có giao dịch thành công hoặc chuyển khoản chờ xác nhận (BR-E08, BR-E11)', async () => {
    const { guard, calls } = setup([{ orderLineId: 2 }]);
    expect(await guard.lockedLineIds([1, 2, 3])).toEqual([2]);
    expect(calls).toEqual([
      {
        where: {
          orderLineId: { in: [1, 2, 3] },
          invoice: {
            OR: [
              { status: { in: ['PARTIALLY_PAID', 'PAID'] } },
              { payments: { some: { status: { in: ['SUCCEEDED', 'PENDING'] } } } },
            ],
          },
        },
        select: { orderLineId: true },
        distinct: ['orderLineId'],
      },
    ]);
  });

  it('đọc trong giao dịch đang mở khi có tx; danh sách rỗng thì không truy vấn', async () => {
    const { guard, calls } = setup([]);
    const txCalls: unknown[] = [];
    const tx = { invoiceLine: { findMany: async (a: unknown) => (txCalls.push(a), [{ orderLineId: 5 }]) } };
    expect(await guard.lockedLineIds([5], tx as never)).toEqual([5]);
    expect(txCalls).toHaveLength(1);
    expect(calls).toHaveLength(0);
    expect(await guard.lockedLineIds([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
