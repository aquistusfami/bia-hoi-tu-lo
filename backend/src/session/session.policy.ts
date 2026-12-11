import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền của module Phiên & order theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class SessionPolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // "Gọi món, gọi thêm" (UC-B01): phục vụ, thu ngân.
  order(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }

  // "Theo dõi khu vực và món sẵn sàng" (UC-B04, NV12): phục vụ.
  viewReadyLines(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU');
  }

  // Danh sách phiên đang mở để nhân viên chọn bàn khi gọi món.
  viewOpenSessions(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU');
  }
}
