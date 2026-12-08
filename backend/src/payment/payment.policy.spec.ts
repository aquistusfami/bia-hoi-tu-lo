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
const allowed = (role: Role, ability: 'prebill' | 'collect' | 'manageTax') =>
  policy.before(as(role)) ?? policy[ability](as(role));

describe('PaymentPolicy (BR-G01)', () => {
  it.each([
    ['PHUC_VU', true, false, false],
    ['BEP', false, false, false],
    ['QUAY_BIA', false, false, false],
    ['THU_NGAN', true, true, false],
    ['QUAN_CA', true, true, true],
  ] as const)(
    '%s: tạm tính %s, thu tiền %s, thuế suất %s',
    (role, prebill, collect, manageTax) => {
      expect(allowed(role, 'prebill')).toBe(prebill);
      expect(allowed(role, 'collect')).toBe(collect);
      expect(allowed(role, 'manageTax')).toBe(manageTax);
    },
  );

  it('chưa đăng nhập thì không có quyền', () => {
    expect(policy.before(null)).toBeUndefined();
    expect(
      policy.prebill(null) || policy.collect(null) || policy.manageTax(null),
    ).toBe(false);
  });
});
