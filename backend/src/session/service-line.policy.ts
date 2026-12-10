import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền của nhóm C (UC-C01, UC-C02) theo ma trận phân quyền (docs/02, mục G),
// docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.2. Bếp/quầy xác nhận hủy qua DispatchPolicy.operateStation.
@Policy()
export class ServiceLinePolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // "Phục vụ món" (UC-C01): phục vụ.
  serve(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU');
  }

  // "Hủy món chưa làm" (UC-C02): phục vụ, thu ngân gửi yêu cầu.
  cancel(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }

  // "Hủy món đã làm, miễn tiền" (UC-C02 A4, A7, BR-C04, BR-C10): quản ca duyệt (before() đã cho qua).
  approveCancel(_user: AuthUser | null) {
    return false;
  }
}
