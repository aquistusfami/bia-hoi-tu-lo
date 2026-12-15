import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền đặt bàn theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class ReservationPolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // "Đặt bàn, sửa, hủy đặt" (UC-A01–A03): phục vụ, thu ngân.
  manage(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }

  // Xem danh sách, bàn còn trống, bàn đang giữ: cùng nhóm đặt bàn.
  read(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }
}
