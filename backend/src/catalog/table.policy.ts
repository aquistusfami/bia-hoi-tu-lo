import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền của sơ đồ bàn theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class TablePolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // Xem sơ đồ bàn để "Đón khách, mở phiên" (UC-A04) và "Chuyển, ghép, tách bàn" (UC-D01): phục vụ, thu ngân.
  view(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }
}
