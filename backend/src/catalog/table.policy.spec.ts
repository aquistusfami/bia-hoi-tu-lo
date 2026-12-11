import type { AuthUser } from '../auth/auth-user.js';
import type { Role } from '../generated/prisma/client.js';
import { TablePolicy } from './table.policy.js';

// Ma trận phân quyền docs/02 mục G (BR-G01): "Đón khách, mở phiên", "Chuyển, ghép, tách bàn".
const policy = new TablePolicy();
const as = (role: Role): AuthUser => ({ id: 1, username: 'u', fullName: 'U', role });
const canView = (role: Role) => policy.before(as(role)) ?? policy.view(as(role));

describe('TablePolicy (BR-G01)', () => {
  it.each([
    ['PHUC_VU', true],
    ['BEP', false],
    ['QUAY_BIA', false],
    ['THU_NGAN', true],
    ['QUAN_CA', true],
  ] as const)('%s xem sơ đồ bàn: %s', (role, expected) => {
    expect(canView(role)).toBe(expected);
  });

  it('chưa đăng nhập thì không có quyền', () => {
    expect(policy.before(null)).toBeUndefined();
    expect(policy.view(null)).toBe(false);
  });
});
