import { describe, expect, it } from 'vitest';
import { crc16, vietQrPayload } from './vietqr.js';

// Đọc chuỗi TLV của EMVCo thành { id: giá trị }.
function parse(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < s.length; ) {
    const id = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    out[id] = s.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}

describe('VietQR chuyển khoản (BR-E11)', () => {
  it('CRC-16/CCITT-FALSE đúng giá trị kiểm chuẩn', () => {
    expect(crc16('123456789')).toBe('29B1');
  });

  it('ghi sẵn số tiền, nội dung là mã hóa đơn, tài khoản của quán', () => {
    const s = vietQrPayload({ bankBin: '970436', accountNo: '0123456789', amount: 390000, content: 'HD12N1' });
    const f = parse(s);
    expect(f['00']).toBe('01');
    expect(f['01']).toBe('12');
    expect(f['53']).toBe('704');
    expect(f['54']).toBe('390000');
    expect(f['58']).toBe('VN');
    expect(parse(f['62'])['08']).toBe('HD12N1');
    const merchant = parse(f['38']);
    expect(merchant['00']).toBe('A000000727');
    expect(merchant['02']).toBe('QRIBFTTA');
    expect(parse(merchant['01'])).toEqual({ '00': '970436', '01': '0123456789' });
  });

  it('trường 63 là CRC của toàn bộ phần trước, kể cả "6304"', () => {
    const s = vietQrPayload({ bankBin: '970436', accountNo: '0123456789', amount: 15000, content: 'HD3N2' });
    expect(s.slice(-8, -4)).toBe('6304');
    expect(s.slice(-4)).toBe(crc16(s.slice(0, -4)));
  });

  it('từ chối số tiền, BIN, nội dung không hợp lệ', () => {
    const ok = { bankBin: '970436', accountNo: '0123456789', amount: 1000, content: 'HD1N1' };
    expect(() => vietQrPayload({ ...ok, amount: 0 })).toThrow();
    expect(() => vietQrPayload({ ...ok, amount: 1.5 })).toThrow();
    expect(() => vietQrPayload({ ...ok, bankBin: '97043' })).toThrow();
    expect(() => vietQrPayload({ ...ok, content: 'Hóa đơn 1' })).toThrow();
  });
});
