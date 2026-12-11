import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';

// BR-G01: quyền của module Ca theo ma trận phân quyền (docs/02, mục G).
@Policy()
export class ShiftPolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  // UC-F01: mọi nhân viên đã đăng nhập đều nhận ca, xem ca của mình.
  receive(user: AuthUser | null) {
    return !!user;
  }

  // UC-F02: mọi nhân viên bàn giao ca của mình, nhận bàn giao giao cho mình (kiểm người nhận ở service).
  handover(user: AuthUser | null) {
    return !!user;
  }

  // UC-F03: thu ngân chốt ca.
  closeCash(user: AuthUser | null) {
    return user?.role === 'THU_NGAN';
  }

  // UC-F02 bước 17: danh sách ca chờ duyệt chỉ quản ca xem (qua before). Duyệt/từ chối: quản ca hoặc PIN quản ca (A6).
  approve() {
    return false;
  }
}
