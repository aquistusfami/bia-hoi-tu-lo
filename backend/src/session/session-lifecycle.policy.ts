import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền mở, kết thúc, chuyển bàn của phiên theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class SessionLifecyclePolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // "Đón khách, mở phiên" (UC-A04): phục vụ, thu ngân.
  open(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }
}
