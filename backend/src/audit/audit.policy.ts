import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';

// BR-G01: UC-G05 chỉ quản ca xem nhật ký.
@Policy()
export class AuditPolicy implements PolicyBefore<AuthUser> {
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  view() {
    return false;
  }
}
