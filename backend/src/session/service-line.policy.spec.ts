import type { AuthUser } from '../auth/auth-user.js';
import type { Role } from '../generated/prisma/client.js';
import { ServiceLinePolicy } from './service-line.policy.js';

// Ma trận phân quyền docs/02 mục G (BR-G01): "Phục vụ món", "Hủy món chưa làm", "Hủy món đã làm, miễn tiền".
const policy = new ServiceLinePolicy();
const as = (role: Role): AuthUser => ({
  id: 1,
  username: 'u',
  fullName: 'U',
  role,
});
const allowed = (role: Role, ability: 'serve' | 'cancel' | 'approveCancel') =>
  policy.before(as(role)) ?? policy[ability](as(role));

describe('ServiceLinePolicy (BR-G01)', () => {
  it.each([
    ['PHUC_VU', true, true, false],
    ['BEP', false, false, false],
    ['QUAY_BIA', false, false, false],
    ['THU_NGAN', false, true, false],
    ['QUAN_CA', true, true, true],
  ] as const)(
    '%s: phục vụ món %s, yêu cầu hủy %s, duyệt hủy %s',
    (role, serve, cancel, approveCancel) => {
      expect(allowed(role, 'serve')).toBe(serve);
      expect(allowed(role, 'cancel')).toBe(cancel);
      expect(allowed(role, 'approveCancel')).toBe(approveCancel);
    },
  );

  it.each(['BEP', 'QUAY_BIA'] as const)(
    '%s gọi phục vụ món thì bị từ chối',
    (role) => {
      expect(policy.before(as(role))).toBeUndefined();
      expect(policy.serve(as(role))).toBe(false);
    },
  );

  it('chưa đăng nhập thì không có quyền', () => {
    expect(policy.before(null)).toBeUndefined();
    expect(
      policy.serve(null) || policy.cancel(null) || policy.approveCancel(null),
    ).toBe(false);
  });
});
