import {
  applyCancel,
  applyWaive,
  type CancelLineQty,
  checkStoppable,
  isChargeable,
  owesCrate,
  qtyCancellable,
  qtyUnprepared,
  qtyWaivable,
  splitCancel,
} from './cancel-quantities.js';
import { LineQuantityError } from './line-quantities.js';

// UC-C02: BR-C01, BR-C02, BR-C04, BR-C07, BR-C10, BR-E03.

const line = (p: Partial<CancelLineQty> = {}): CancelLineQty => ({
  status: 'SENT',
  qtyOrdered: 3,
  qtyPrepared: 0,
  qtyServed: 0,
  qtyCancelled: 0,
  qtyReturned: 0,
  qtyWaived: 0,
  ...p,
});

describe('qtyCancellable, qtyUnprepared, qtyWaivable', () => {
  it('Đã gửi: hủy được hết, chưa làm hết', () => {
    expect(qtyCancellable(line())).toBe(3);
    expect(qtyUnprepared(line())).toBe(3);
  });

  it('đã phục vụ không hủy được (BR-C01: đã phục vụ + đã hủy ≤ đã gọi)', () => {
    const l = line({
      status: 'READY',
      qtyPrepared: 3,
      qtyServed: 1,
      qtyCancelled: 1,
    });
    expect(qtyCancellable(l)).toBe(1);
    expect(qtyUnprepared(l)).toBe(0);
  });

  it.each(['NOT_SENT', 'SERVED', 'CANCELLED', 'RETURNED'] as const)(
    'trạng thái %s: không hủy được',
    (status) => {
      expect(qtyCancellable(line({ status }))).toBe(0);
    },
  );

  it('miễn tiền chỉ trên phần đã phục vụ chưa trả, chưa miễn (BR-E03)', () => {
    expect(
      qtyWaivable(
        line({
          status: 'SERVED',
          qtyPrepared: 3,
          qtyServed: 3,
          qtyReturned: 1,
          qtyWaived: 1,
        }),
      ),
    ).toBe(1);
  });
});

describe('isChargeable (BR-E16)', () => {
  it.each([
    ['chưa phục vụ xong', { status: 'READY' }, true],
    ['đã phục vụ, còn tính tiền', { status: 'SERVED', qtyServed: 3, qtyWaived: 2 }, true],
    ['đã miễn hết', { status: 'SERVED', qtyServed: 3, qtyWaived: 3 }, false],
    ['phần trả, phần miễn', { status: 'SERVED', qtyServed: 3, qtyReturned: 1, qtyWaived: 2 }, false],
    ['nháp', { status: 'NOT_SENT' }, false],
    ['đã hủy', { status: 'CANCELLED', qtyCancelled: 3 }, false],
  ] as const)('%s', (_name, part, expected) => {
    expect(isChargeable(line(part))).toBe(expected);
  });
});

describe('owesCrate (BR-E04, BR-E16)', () => {
  const crate = { qtyServed: 1, qtyWaived: 0, unitPrice: 300_000, bottlesReturned: 20, saleUnit: { refundPerBottle: 14_000 } };
  it.each([
    ['V5: trả đủ 20 chai vẫn còn 20.000đ', {}, true],
    ['giá hoàn bằng giá két', { saleUnit: { refundPerBottle: 15_000 } }, false],
    ['két được miễn', { qtyWaived: 1, bottlesReturned: 0 }, false],
    ['món không bán theo két', { bottlesReturned: 0, saleUnit: { refundPerBottle: null } }, false],
  ])('%s', (_name, part, expected) => {
    expect(owesCrate({ ...crate, ...part })).toBe(expected);
  });
});

describe('splitCancel (BR-C04, mục 4.2)', () => {
  it('Đã gửi: tất cả gửi bếp/quầy', () => {
    expect(splitCancel(line(), 2)).toEqual({ toStation: 2, toSupervisor: 0 });
  });

  it('Sẵn sàng: tất cả chờ quản ca duyệt (A4)', () => {
    expect(splitCancel(line({ status: 'READY', qtyPrepared: 3 }), 2)).toEqual({
      toStation: 0,
      toSupervisor: 2,
    });
  });

  it('dòng nhiều phần: phần chưa làm gửi bếp/quầy trước, phần đã làm chờ duyệt', () => {
    const l = line({ status: 'IN_PROGRESS', qtyPrepared: 1 });
    expect(splitCancel(l, 1)).toEqual({ toStation: 1, toSupervisor: 0 });
    expect(splitCancel(l, 3)).toEqual({ toStation: 2, toSupervisor: 1 });
  });

  it('vượt số còn hủy được: lỗi', () => {
    expect(() =>
      splitCancel(line({ status: 'READY', qtyPrepared: 3, qtyServed: 2 }), 2),
    ).toThrow(LineQuantityError);
  });

  it('món đã phục vụ hết: lỗi gợi ý trả đồ hoặc miễn tiền', () => {
    expect(() =>
      splitCancel(line({ status: 'SERVED', qtyPrepared: 3, qtyServed: 3 }), 1),
    ).toThrow(/miễn tiền/);
  });

  it.each([0, -1, 1.5])('số lượng %s: lỗi', (q) => {
    expect(() => splitCancel(line(), q)).toThrow(LineQuantityError);
  });
});

describe('applyCancel (BR-C07, mục 5.2)', () => {
  it('hủy hết: Đã hủy', () => {
    expect(applyCancel(line(), 3)).toEqual({
      qtyCancelled: 3,
      status: 'CANCELLED',
    });
  });

  it('hủy một phần chưa làm: giữ Đã gửi', () => {
    expect(applyCancel(line(), 1)).toEqual({ qtyCancelled: 1, status: 'SENT' });
  });

  it('Đang làm, đã làm đủ phần còn lại: Sẵn sàng', () => {
    expect(
      applyCancel(line({ status: 'IN_PROGRESS', qtyPrepared: 2 }), 1),
    ).toEqual({
      qtyCancelled: 1,
      status: 'READY',
    });
  });

  it('đã phục vụ đủ phần còn lại: Đã phục vụ (BR-C02)', () => {
    expect(
      applyCancel(line({ status: 'READY', qtyPrepared: 3, qtyServed: 2 }), 1),
    ).toEqual({ qtyCancelled: 1, status: 'SERVED' });
  });

  it('hủy món đã làm không giảm số đã chuẩn bị (BR-C01 bản chốt #55)', () => {
    const l = line({ status: 'READY', qtyPrepared: 3 });
    expect(applyCancel(l, 2)).toEqual({ qtyCancelled: 2, status: 'READY' });
    expect(l.qtyPrepared).toBe(3);
  });

  it('vượt số còn hủy được: lỗi', () => {
    expect(() => applyCancel(line({ qtyCancelled: 2 }), 2)).toThrow(
      LineQuantityError,
    );
  });
});

describe('checkStoppable (bước 5, A2, A3)', () => {
  it('0 … min(số yêu cầu, phần chưa làm) hợp lệ', () => {
    const l = line({ status: 'IN_PROGRESS', qtyPrepared: 1 });
    expect(() => checkStoppable(l, 2, 0)).not.toThrow();
    expect(() => checkStoppable(l, 2, 2)).not.toThrow();
  });

  it('bếp đã làm xong thêm sau khi nhận yêu cầu: không dừng quá phần chưa làm', () => {
    const l = line({ status: 'IN_PROGRESS', qtyPrepared: 2 });
    expect(() => checkStoppable(l, 2, 2)).toThrow(/tối đa 1/);
  });

  it.each([-1, 1.5])('số %s: lỗi', (s) => {
    expect(() => checkStoppable(line(), 2, s)).toThrow(LineQuantityError);
  });
});

describe('applyWaive (A7, A8, BR-C10)', () => {
  const served = line({ status: 'SERVED', qtyPrepared: 3, qtyServed: 3 });

  it('cộng số được miễn', () => {
    expect(applyWaive(served, 2)).toBe(2);
    expect(applyWaive({ ...served, qtyWaived: 1 }, 2)).toBe(3);
  });

  it('chưa phục vụ thì không miễn được', () => {
    expect(() => applyWaive(line(), 1)).toThrow(/không còn phần đã phục vụ/);
  });

  it('vượt phần đã phục vụ chưa trả, chưa miễn: lỗi', () => {
    expect(() => applyWaive({ ...served, qtyReturned: 2 }, 2)).toThrow(
      LineQuantityError,
    );
  });
});
