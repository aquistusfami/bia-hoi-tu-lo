import type { AuthUser } from '../auth/auth-user.js';
import type { Role } from '../generated/prisma/client.js';
import { PaymentPolicy } from './payment.policy.js';

// Ma trận phân quyền docs/02 mục G (BR-G01): "Kiểm đồ, tạm tính", "Tách hóa đơn, thu tiền", "Danh mục, giá, tham số P".
const policy = new PaymentPolicy();
const as = (role: Role): AuthUser => ({
  id: 1,
  username: 'u',
  fullName: 'U',
  role,
});
const allowed = (role: Role, ability: 'prebill' | 'collect' | 'manageTax' | 'manageExcess' | 'writeOff') =>
  policy.before(as(role)) ?? policy[ability](as(role));

describe('PaymentPolicy (BR-G01)', () => {
  it.each([
    ['PHUC_VU', true, false, false, true],
    ['BEP', false, false, false, false],
    ['QUAY_BIA', false, false, false, false],
    ['THU_NGAN', true, true, false, true],
    ['QUAN_CA', true, true, true, true],
  ] as const)(
    '%s: tạm tính %s, thu tiền %s, thuế suất %s, báo thất thu %s',
    (role, prebill, collect, manageTax, writeOff) => {
      expect(allowed(role, 'prebill')).toBe(prebill);
      expect(allowed(role, 'collect')).toBe(collect);
      expect(allowed(role, 'manageExcess')).toBe(role === 'QUAN_CA');
      expect(allowed(role, 'manageTax')).toBe(manageTax);
      expect(allowed(role, 'writeOff')).toBe(writeOff); // dòng "Đóng phiên thất thu", quản ca duyệt bằng PIN (BR-E16)
    },
  );

  it('chưa đăng nhập thì không có quyền', () => {
    expect(policy.before(null)).toBeUndefined();
    expect(
      policy.prebill(null) || policy.collect(null) || policy.manageTax(null) || policy.writeOff(null),
    ).toBe(false);
  });
});
