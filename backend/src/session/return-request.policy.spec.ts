import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../auth/auth-user.js';
import type { Role } from '../generated/prisma/client.js';
import { ReturnPolicy } from './return-request.policy.js';

// Ma trận phân quyền docs/02 mục G (BR-G01): "Kiểm đồ, tạm tính", "Xác nhận đồ trả".
const policy = new ReturnPolicy();
const as = (role: Role): AuthUser => ({
  id: 1,
  username: 'u',
  fullName: 'U',
  role,
});
const allowed = (role: Role, ability: 'check' | 'confirm') =>
  policy.before(as(role)) ?? policy[ability](as(role));

describe('ReturnPolicy (BR-G01)', () => {
  it.each([
    ['PHUC_VU', true, false],
    ['BEP', false, false],
    ['QUAY_BIA', false, true],
    ['THU_NGAN', true, false],
    ['QUAN_CA', true, true],
  ] as const)('%s: kiểm đồ %s, xác nhận đồ trả %s', (role, check, confirm) => {
    expect(allowed(role, 'check')).toBe(check);
    expect(allowed(role, 'confirm')).toBe(confirm);
  });

  it('chưa đăng nhập: không có quyền', () => {
    expect(policy.before(null) ?? policy.check(null)).toBe(false);
    expect(policy.before(null) ?? policy.confirm(null)).toBe(false);
  });
});
