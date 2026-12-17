import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

// BR-G01: quyền của module Thanh toán theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class PaymentPolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // "Kiểm đồ, tạm tính" (UC-E01): phục vụ, thu ngân.
  prebill(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }

  // "Tách hóa đơn, thu tiền" (UC-E02, UC-E03): thu ngân. Phục vụ thu hộ chưa cài ở bản Bắt buộc (nhom-eh.md mục 4 điểm 9).
  collect(user: AuthUser | null) {
    return hasRole(user, 'THU_NGAN');
  }

  // "Giảm giá trong P05" (UC-E04, BR-E13): thu ngân; vượt P05 cần quản ca duyệt PIN trong cùng yêu cầu (before() đã cho qua).
  discount(user: AuthUser | null) {
    return hasRole(user, 'THU_NGAN');
  }

  // "Đóng phiên thất thu (khách bỏ về)" (UC-F04 A3, BR-E16): phục vụ, thu ngân báo; quản ca duyệt bằng PIN trong cùng yêu cầu.
  writeOff(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }

  manageExcess(_user: AuthUser | null) {
    return false; // Chỉ quản ca qua before().
  }

  // "Danh mục, giá, tham số P" – thuế suất P13 (UC-H01, BR-H13): chỉ quản ca (before() đã cho qua).
  manageTax(_user: AuthUser | null) {
    return false;
  }
}
