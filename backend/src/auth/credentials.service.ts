import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { type LockoutParam, ParamService } from '../common/param.service.js';
import { AccountRepository } from './account.repository.js';
import type { Account } from '../generated/prisma/client.js';
import type { AuthUser } from './auth-user.js';

export type LoginResult =
  | { outcome: 'SUCCESS'; user: AuthUser }
  | { outcome: 'INVALID_CREDENTIALS' }
  | { outcome: 'LOCKED'; lockedUntil: Date }
  | { outcome: 'DISABLED' }
  | { outcome: 'NO_PIN' };

// UC-G01 Đăng nhập, theo docs/04-mau-use-case-dang-nhap.md (luồng chính, A2–A4) và docs/dac-ta/nhom-fg.md (A6, A7).
@Injectable()
export class CredentialsService {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly hasher: PasswordHasher,
    private readonly clock: ClockService,
    private readonly params: ParamService,
    private readonly audit: AuditService,
    private readonly currentShift: CurrentShift,
  ) {}

  async login(username: string, password: string, device?: string): Promise<LoginResult> {
    const name = username.trim().toLowerCase();
    const found = await this.accounts.findByUsername(name);
    // Không có tài khoản vẫn so một bản băm giả: thời gian trả lời không lộ tên nào tồn tại (A2).
    const passwordOk = await this.hasher.verify(password, found?.passwordHash);
    return this.finish(found, name, passwordOk, device);
  }

  // A6: đăng nhập nhanh bằng PIN trên thiết bị dùng chung. Lần sai tính chung với mật khẩu (A1–A5, P11).
  async loginWithPin(username: string, pin: string, device?: string): Promise<LoginResult> {
    const name = username.trim().toLowerCase();
    const found = await this.accounts.findByUsername(name);
    const pinOk = await this.hasher.verify(pin, found?.pinHash ?? undefined);
    if (found && !found.pinHash && found.status === 'ACTIVE') return { outcome: 'NO_PIN' }; // A7: không tính lần sai
    return this.finish(found, name, pinOk, device);
  }

  private async finish(found: Account | null, name: string, secretOk: boolean, device?: string): Promise<LoginResult> {
    const now = this.clock.now();
    const fail = async (result: Exclude<LoginResult, { outcome: 'SUCCESS' }>) => {
      // BR-G05: đăng nhập sai ghi nhật ký; không bao giờ ghi mật khẩu hay PIN.
      await this.audit.record({ action: 'LOGIN_FAILED', actorId: found?.id, device, target: name, reason: result.outcome });
      return result;
    };

    if (!found) return fail({ outcome: 'INVALID_CREDENTIALS' });
    if (found.status === 'DISABLED') return fail({ outcome: 'DISABLED' }); // A4
    if (found.lockedUntil && found.lockedUntil > now) return fail({ outcome: 'LOCKED', lockedUntil: found.lockedUntil }); // A3

    if (!secretOk) {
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

  // P10: số phút không thao tác thì giao diện tự khóa màn hình (BR-G03, UC-G01 A8).
  async idleLockMinutes(): Promise<number> {
    return (await this.params.get<{ minutes: number }>('P10')).minutes;
  }

  // UC-G04 bước 3: kiểm PIN quản ca trong cùng yêu cầu với thao tác gốc (BR-G01). Gọi ngoài giao dịch của thao tác gốc
  // để lần sai PIN vẫn được lưu khi thao tác gốc hoàn tác. Trả quản ca duyệt; sai thì ném lỗi.
  async verifySupervisorPin(supervisorId: number, pin: string, action: string, device?: string): Promise<AuthUser> {
    const found = await this.accounts.findById(supervisorId);
    const pinOk = await this.hasher.verify(pin, found?.pinHash ?? undefined);
    const now = this.clock.now();
    const fail = async (reason: string, error: Error) => {
      await this.audit.record({ action: 'SUPERVISOR_PIN_FAILED', actorId: found?.id, device, target: action, reason });
      throw error;
    };

    if (!found || found.role !== 'QUAN_CA' || found.status !== 'ACTIVE' || !found.pinHash)
      return fail('NOT_SUPERVISOR', new ForbiddenException('Không phải tài khoản quản ca đang hoạt động có PIN'));
    if (found.lockedUntil && found.lockedUntil > now)
      return fail('LOCKED', new ForbiddenException(`Tài khoản quản ca đang bị khóa tới ${found.lockedUntil.toISOString()}`));
    if (!pinOk) {
      // A1 + BR-G03/P11: sai đủ số lần thì khóa tạm.
      const p11 = await this.params.get<LockoutParam>('P11');
      const updated = await this.accounts.incrementFailures(found.id);
      if (updated.failedAttempts >= p11.maxAttempts) {
        await this.accounts.lock(found.id, new Date(now.getTime() + p11.lockMinutes * 60_000));
        return fail('LOCKED', new ForbiddenException('Sai PIN quá số lần cho phép, tài khoản quản ca bị khóa tạm'));
      }
      return fail('WRONG_PIN', new UnauthorizedException('PIN không đúng'));
    }
    if (!(await this.currentShift.findOpen(found.id))) return fail('NO_SHIFT', new ForbiddenException('Quản ca chưa nhận ca')); // tiền điều kiện UC-G04
    if (found.failedAttempts > 0 || found.lockedUntil) await this.accounts.resetFailures(found.id);
    return { id: found.id, username: found.username, fullName: found.fullName, role: found.role };
  }

  hashSecret(secret: string) {
    return this.hasher.hash(secret);
  }
}
