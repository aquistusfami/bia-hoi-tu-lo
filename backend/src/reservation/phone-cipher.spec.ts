import { randomBytes } from 'node:crypto';
import { decryptPhone, encryptPhone, resolvePhoneKey, shortenName } from './phone-cipher.js';

describe('phone-cipher (BR-G06, BR-G07)', () => {
  const key = randomBytes(32);

  it('mã hóa rồi giải mã trả lại đúng SĐT, bản lưu không chứa SĐT gốc', () => {
    const stored = encryptPhone('0901234567', key);
    expect(stored).not.toContain('0901234567');
    expect(decryptPhone(stored, key)).toBe('0901234567');
  });

  it('hai lần mã hóa cùng SĐT ra bản khác nhau (IV ngẫu nhiên)', () => {
    expect(encryptPhone('0901234567', key)).not.toBe(encryptPhone('0901234567', key));
  });

  it('khóa khác hoặc dữ liệu chưa mã hóa: trả null, không ném lỗi', () => {
    expect(decryptPhone(encryptPhone('0901234567', key), randomBytes(32))).toBeNull();
    expect(decryptPhone('0901234567', key)).toBeNull();
  });

  it('rút gọn tên thành viết tắt, chạy lại vẫn giữ nguyên (BR-G07)', () => {
    expect(shortenName('Nguyễn Văn An')).toBe('N. V. A.');
    expect(shortenName('N. V. A.')).toBe('N. V. A.');
  });
});

describe('resolvePhoneKey (BR-G06)', () => {
  it('chưa đặt PHONE_KEY: khóa ổn định giữa các lần gọi, seed và máy chủ giải mã được của nhau', () => {
    const saved = process.env.PHONE_KEY;
    delete process.env.PHONE_KEY;
    try {
      expect(decryptPhone(encryptPhone('0912345678', resolvePhoneKey()), resolvePhoneKey())).toBe('0912345678');
    } finally {
      if (saved !== undefined) process.env.PHONE_KEY = saved;
    }
  });
});
