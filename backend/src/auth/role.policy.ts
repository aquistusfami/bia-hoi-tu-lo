import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { Role } from '../generated/prisma/client.js';
import type { AuthUser } from './auth-user.js';

// BR-G01: kiểm quyền ở backend theo ma trận phân quyền (docs/02, mục G).
// Mỗi module viết policy riêng theo mẫu này: một ability cho một dòng của ma trận.
export const hasRole = (user: AuthUser | null, ...roles: Role[]) => !!user && roles.includes(user.role);

@Policy()
export class AccountPolicy implements PolicyBefore<AuthUser> {
  // Quản ca có mọi quyền của các vai khác.
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // UC-G02 Quản lý tài khoản, vai trò: chỉ quản ca (before() đã cho qua).
  manage(_user: AuthUser | null) {
    return false;
  }

  // UC-G04: mọi nhân viên mở được hộp duyệt PIN (chọn tên quản ca).
  listSupervisors(user: AuthUser | null) {
    return !!user;
  }
}
