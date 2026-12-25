import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền của module Điều phối bếp/quầy theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class DispatchPolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // Chế biến, báo sẵn sàng, báo hết món, in lại phiếu trạm (UC-B02, UC-B03).
  operateStation(user: AuthUser | null) {
    return hasRole(user, 'BEP', 'QUAY_BIA');
  }

  // Món chờ quá P06 (BR-B09): báo quản ca; phục vụ, thu ngân thấy dấu món chậm trên sơ đồ bàn.
  viewOverdue(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }
}
