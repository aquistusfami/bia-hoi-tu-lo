import { describe, expect, it } from 'vitest';
import {
  applyReturn,
  isReturnable,
  LineQuantityError,
  maxReturn,
  type ReturnLineQty,
  returnsByBottle,
  type ReturnUnit,
} from './line-quantities.js';

// Quy tắc số lượng khi trả đồ (UC-E01 bước 5–7, A3; BR-C08, BR-E03, BR-E04, P07).

const chai: ReturnUnit = {
  name: 'chai',
  bottlesPerUnit: null,
  refundPerBottle: null,
};
const lon: ReturnUnit = {
  name: ' Lon ',
  bottlesPerUnit: null,
  refundPerBottle: null,
};
const ket: ReturnUnit = {
  name: 'két',
  bottlesPerUnit: 20,
  refundPerBottle: 19000,
};
const ketKhongGiaHoan: ReturnUnit = {
  name: 'két',
  bottlesPerUnit: 24,
  refundPerBottle: null,
};
const coc: ReturnUnit = {
  name: 'cốc',
  bottlesPerUnit: null,
  refundPerBottle: null,
};

const line = (p: Partial<ReturnLineQty> = {}): ReturnLineQty => ({
  status: 'SERVED',
  qtyServed: 10,
  qtyReturned: 0,
  qtyWaived: 0,
  bottlesReturned: 0,
  ...p,
});

describe('isReturnable, returnsByBottle (P07, BR-E04)', () => {
  it.each([
    [chai, true, false],
    [lon, true, false],
    [ket, true, true],
    [ketKhongGiaHoan, true, false],
    [coc, false, false],
  ])('%o: trả được %s, theo chai %s', (unit, returnable, byBottle) => {
    expect(isReturnable(unit)).toBe(returnable);
    expect(returnsByBottle(unit)).toBe(byBottle);
  });
});

describe('maxReturn (UC-E01 A3)', () => {
  it('đơn vị thường: đã phục vụ − đã trả − được miễn', () => {
    expect(maxReturn(line({ qtyReturned: 2, qtyWaived: 1 }), chai)).toBe(7);
  });

  it('két: (đã phục vụ − được miễn) × số chai − số chai đã trả', () => {
    expect(
      maxReturn(line({ qtyServed: 2, qtyWaived: 0, bottlesReturned: 5 }), ket),
    ).toBe(35);
  });

  it('két không có giá hoàn: trả nguyên két theo đơn vị bán', () => {
    expect(maxReturn(line({ qtyServed: 2 }), ketKhongGiaHoan)).toBe(2);
  });

  it('bia hơi (cốc): 0', () => {
    expect(maxReturn(line(), coc)).toBe(0);
  });
});

describe('applyReturn (BR-C08)', () => {
  it('đơn vị thường: cộng qtyReturned, còn số tính tiền thì giữ Đã phục vụ', () => {
    expect(applyReturn(line(), chai, 3)).toEqual({
      qtyReturned: 3,
      bottlesReturned: 0,
      status: 'SERVED',
    });
  });

  it('trả hết phần chưa miễn: Đã trả', () => {
    expect(applyReturn(line({ qtyWaived: 2 }), chai, 8)).toMatchObject({
      qtyReturned: 8,
      status: 'RETURNED',
    });
  });

  it('két (ví dụ V5): cộng bottlesReturned, không đổi qtyReturned', () => {
    expect(applyReturn(line({ qtyServed: 2 }), ket, 5)).toEqual({
      qtyReturned: 0,
      bottlesReturned: 5,
      status: 'SERVED',
    });
  });

  it('két trả hết số chai: Đã trả', () => {
    expect(
      applyReturn(line({ qtyServed: 2, bottlesReturned: 30 }), ket, 10),
    ).toMatchObject({ bottlesReturned: 40, status: 'RETURNED' });
  });

  it('dòng còn món chưa phục vụ: giữ trạng thái dù trả hết số đã phục vụ', () => {
    expect(
      applyReturn(line({ status: 'READY', qtyServed: 2 }), chai, 2),
    ).toMatchObject({ qtyReturned: 2, status: 'READY' });
  });

  it('quầy nhận 0 (A4): không đổi số, không đổi trạng thái', () => {
    expect(applyReturn(line({ qtyServed: 2, qtyWaived: 2 }), chai, 0)).toEqual({
      qtyReturned: 0,
      bottlesReturned: 0,
      status: 'SERVED',
    });
  });

  it.each([
    ['vượt số còn trả được', line({ qtyReturned: 9 }), chai, 2],
    ['két vượt số chai', line({ qtyServed: 1 }), ket, 21],
    ['số âm', line(), chai, -1],
    ['số lẻ', line(), chai, 1.5],
    ['bia hơi đã rót (P07)', line(), coc, 1],
  ] as const)('%s: LineQuantityError (A3)', (_name, l, unit, q) => {
    expect(() => applyReturn(l, unit, q)).toThrow(LineQuantityError);
  });
});
