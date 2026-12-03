import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { ClockService } from '../common/clock.service.js';
import { type LockoutParam, ParamService } from '../common/param.service.js';
import { AccountRepository } from './account.repository.js';
import type { AuthUser } from './auth-user.js';

export type LoginResult =
  | { outcome: 'SUCCESS'; user: AuthUser }
  | { outcome: 'INVALID_CREDENTIALS' }
  | { outcome: 'LOCKED'; lockedUntil: Date }
  | { outcome: 'DISABLED' };

// UC-G01 Đăng nhập, theo docs/04-mau-use-case-dang-nhap.md (luồng chính, A2–A4).
@Injectable()
export class CredentialsService {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly hasher: PasswordHasher,
    private readonly clock: ClockService,
    private readonly params: ParamService,
    private readonly audit: AuditService,
  ) {}

  async login(username: string, password: string, device?: string): Promise<LoginResult> {
    const name = username.trim().toLowerCase();
    const found = await this.accounts.findByUsername(name);
    // Không có tài khoản vẫn so một bản băm giả: thời gian trả lời không lộ tên nào tồn tại (A2).
    const passwordOk = await this.hasher.verify(password, found?.passwordHash);
    const now = this.clock.now();

    const fail = async (result: Exclude<LoginResult, { outcome: 'SUCCESS' }>) => {
      // BR-G05: đăng nhập sai ghi nhật ký; không bao giờ ghi mật khẩu.
      await this.audit.record({ action: 'LOGIN_FAILED', actorId: found?.id, device, target: name, reason: result.outcome });
      return result;
    };

    if (!found) return fail({ outcome: 'INVALID_CREDENTIALS' });
    if (found.status === 'DISABLED') return fail({ outcome: 'DISABLED' }); // A4
    if (found.lockedUntil && found.lockedUntil > now) return fail({ outcome: 'LOCKED', lockedUntil: found.lockedUntil }); // A3

    if (!passwordOk) {
      // A2 + BR-G03/P11: sai đủ số lần thì khóa tạm.
      const p11 = await this.params.get<LockoutParam>('P11');
      const updated = await this.accounts.incrementFailures(found.id);
      if (updated.failedAttempts >= p11.maxAttempts) {
        const lockedUntil = new Date(now.getTime() + p11.lockMinutes * 60_000);
        await this.accounts.lock(found.id, lockedUntil);
        return fail({ outcome: 'LOCKED', lockedUntil });
      }
      return fail({ outcome: 'INVALID_CREDENTIALS' });
    }

    if (found.failedAttempts > 0 || found.lockedUntil) await this.accounts.resetFailures(found.id);
    return { outcome: 'SUCCESS', user: { id: found.id, username: found.username, fullName: found.fullName, role: found.role } };
  }
}
