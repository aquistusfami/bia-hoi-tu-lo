import {
  Policy,
  type PolicyBefore,
} from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasRole } from '../auth/role.policy.js';

@Policy()
export class ReservationPolicy
  implements PolicyBefore<AuthUser>
{
  before(user: AuthUser | null) {
    if (user?.role === 'QUAN_CA') return true;
  }

  manage(user: AuthUser | null) {
    return hasRole(user, 'PHUC_VU', 'THU_NGAN');
  }
}