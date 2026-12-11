import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền trả đồ (UC-E01 bước 4–7) theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class ReturnPolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // "Kiểm đồ, tạm tính": phục vụ, thu ngân ghi đồ trả, rút yêu cầu.
  check(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }

  // "Xác nhận đồ trả" (BR-C08): quầy bia.
  confirm(user: AuthUser | null) {
    return hasRole(user, 'QUAY_BIA');
  }
}
