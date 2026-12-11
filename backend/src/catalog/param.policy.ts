import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';

// BR-G09: tham số P chỉ quản ca/quản lý xem và sửa.
@Policy()
export class ParamPolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  manage() {
    return false;
  }
}
