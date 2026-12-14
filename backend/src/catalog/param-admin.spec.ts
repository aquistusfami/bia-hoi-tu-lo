import { maskPhones } from '../audit/audit.service.js';
import { validateParamValue } from './param-admin.service.js';

describe('validateParamValue (UC-G03 bước 3, A1)', () => {
  it('giữ đúng khóa, kiểu và miền', () => {
    expect(validateParamValue({ minutes: 15 }, { minutes: 20 })).toBeNull();
    expect(validateParamValue({ minutes: 15 }, { minutes: 0 })).toMatch('nguyên dương');
    expect(validateParamValue({ minutes: 15 }, { minutes: 2.5 })).toMatch('nguyên dương');
    expect(validateParamValue({ minutes: 15 }, { minutes: '20' })).toMatch('phải là số');
    expect(validateParamValue({ minutes: 15 }, { mins: 20 })).toMatch('đúng các mục');
    expect(validateParamValue({ maxPercent: 5, maxAmount: 50000 }, { maxPercent: 120, maxAmount: 0 })).toMatch('không quá 100');
    expect(validateParamValue({ amount: 50000 }, { amount: -1 })).toMatch('không được âm');
    expect(validateParamValue({ enabled: true }, { enabled: false })).toBeNull();
    expect(validateParamValue({ text: 'a' }, { text: ' ' })).toMatch('trống');
  });

  it('P20: bankBin gồm đúng 6 chữ số (BR-E11)', () => {
    const p20 = { bankBin: '970436', accountNo: '0123456789', accountName: 'BIA HOI TU LO DEMO', demo: true };
    expect(validateParamValue(p20, { ...p20, bankBin: '970422' })).toBeNull();
    expect(validateParamValue(p20, { ...p20, bankBin: '97043' })).toMatch('6 chữ số');
    expect(validateParamValue(p20, { ...p20, bankBin: '9704361' })).toMatch('6 chữ số');
    expect(validateParamValue(p20, { ...p20, bankBin: '97043A' })).toMatch('6 chữ số');
    expect(validateParamValue(p20, { ...p20, bankBin: ' 970436' })).toMatch('6 chữ số');
  });
});

describe('maskPhones (BR-G06)', () => {
  it('che số điện thoại, giữ số khác', () => {
    expect(maskPhones('{"phone":"0912345678","n":"+84912345678","id":12345}')).toBe('{"phone":"091****678","n":"+84******678","id":12345}');
  });
});
