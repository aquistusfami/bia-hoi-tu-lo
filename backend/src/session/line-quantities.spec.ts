import { describe, expect, it } from 'vitest';
import {
  applyServe,
  LineQuantityError,
  qtyServable,
  type LineQty,
} from './line-quantities.js';

// Quy tắc số lượng khi phục vụ (UC-C01, BR-C01 bản chốt #55, BR-C02).

const line = (p: Partial<LineQty> = {}): LineQty => ({
  status: 'READY',
  qtyOrdered: 5,
  qtyPrepared: 5,
  qtyServed: 0,
  qtyCancelled: 0,
  ...p,
});

describe('qtyServable (BR-C01)', () => {
  it('dòng đã làm đủ, chưa phục vụ: bằng số đã chuẩn bị', () => {
    expect(qtyServable(line())).toBe(5);
  });

  it('trừ số đã phục vụ', () => {
    expect(qtyServable(line({ qtyServed: 2 }))).toBe(3);
  });

  it('làm một phần: chỉ phục vụ được số đã chuẩn bị', () => {
    expect(qtyServable(line({ status: 'IN_PROGRESS', qtyPrepared: 2 }))).toBe(2);
  });

  it('chưa làm: 0', () => {
    expect(qtyServable(line({ status: 'SENT', qtyPrepared: 0 }))).toBe(0);
  });

  it('hủy phần chưa làm: giới hạn bởi số đã chuẩn bị', () => {
    expect(qtyServable(line({ qtyPrepared: 3, qtyCancelled: 2 }))).toBe(3);
  });

  it('hủy món đã làm (#55): qtyPrepared không giảm, lấy min theo số còn hiệu lực', () => {
    expect(qtyServable(line({ qtyPrepared: 5, qtyCancelled: 2 }))).toBe(3);
  });

  it('hủy hết: 0', () => {
    expect(qtyServable(line({ status: 'CANCELLED', qtyCancelled: 5 }))).toBe(0);
  });

  it('đã phục vụ đủ: 0', () => {
    expect(qtyServable(line({ status: 'SERVED', qtyServed: 5 }))).toBe(0);
  });

  it('phục vụ rồi mới hủy phần đã làm: không âm', () => {
    expect(qtyServable(line({ qtyServed: 4, qtyCancelled: 2 }))).toBe(0);
  });
});

describe('applyServe (BR-C01, BR-C02)', () => {
  it('phục vụ một phần (A1): cộng số, giữ trạng thái', () => {
    expect(applyServe(line(), 2)).toEqual({ qtyServed: 2, status: 'READY' });
  });

  it('phục vụ một phần khi đang làm: giữ Đang làm', () => {
    expect(
      applyServe(line({ status: 'IN_PROGRESS', qtyPrepared: 2 }), 2),
    ).toEqual({ qtyServed: 2, status: 'IN_PROGRESS' });
  });

  it('phục vụ đủ một lần: Đã phục vụ (BR-C02)', () => {
    expect(applyServe(line(), 5)).toEqual({ qtyServed: 5, status: 'SERVED' });
  });

  it('phục vụ nhiều lần, lần cuối đủ: Đã phục vụ', () => {
    expect(applyServe(line({ qtyServed: 3 }), 2)).toEqual({
      qtyServed: 5,
      status: 'SERVED',
    });
  });

  it('đủ số còn hiệu lực sau khi hủy (ordered − cancelled): Đã phục vụ', () => {
    expect(applyServe(line({ qtyPrepared: 3, qtyCancelled: 2 }), 3)).toEqual({
      qtyServed: 3,
      status: 'SERVED',
    });
  });

  it('hủy món đã làm (#55): phục vụ phần còn lại thì Đã phục vụ', () => {
    expect(
      applyServe(line({ qtyPrepared: 5, qtyCancelled: 2, qtyServed: 1 }), 2),
    ).toEqual({ qtyServed: 3, status: 'SERVED' });
  });

  it('không sửa đối tượng đầu vào', () => {
    const l = line();
    applyServe(l, 2);
    expect(l.qtyServed).toBe(0);
  });

  it.each([0, -1])('từ chối số lượng %d (<= 0)', (q) => {
    expect(() => applyServe(line(), q)).toThrow(LineQuantityError);
  });

  it('từ chối số không nguyên', () => {
    expect(() => applyServe(line(), 1.5)).toThrow(LineQuantityError);
  });

  it('từ chối vượt số đã chuẩn bị (A2)', () => {
    expect(() =>
      applyServe(line({ status: 'IN_PROGRESS', qtyPrepared: 2 }), 3),
    ).toThrow(LineQuantityError);
  });

  it('từ chối vượt số còn hiệu lực khi hủy món đã làm (#55)', () => {
    expect(() =>
      applyServe(line({ qtyPrepared: 5, qtyCancelled: 2 }), 4),
    ).toThrow(LineQuantityError);
  });

  it('từ chối khi không còn gì để phục vụ', () => {
    expect(() =>
      applyServe(line({ status: 'SERVED', qtyServed: 5 }), 1),
    ).toThrow(LineQuantityError);
  });
});
