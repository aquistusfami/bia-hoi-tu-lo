import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền của module Danh mục theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class CatalogPolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // Xem thực đơn để gọi món hoặc kiểm trạng thái hết món (UC-B01, UC-B03).
  readMenu(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'BEP', 'QUAY_BIA', 'THU_NGAN');
  }

  // Quản lý thực đơn, đơn vị bán, giá (UC-G03, BR-G09): chỉ quản ca (before() đã cho qua).
  manageMenu(_user: AuthUser | null) {
    return false;
  }
}
