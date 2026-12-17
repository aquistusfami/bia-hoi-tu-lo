import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { type DbTx, isUniqueViolation, PrismaService } from '../common/prisma.service.js';
import type { AccountStatus, Role } from '../generated/prisma/client.js';
import { AccountRepository } from './account.repository.js';
import type { AuthUser } from './auth-user.js';
import { CredentialsService } from './credentials.service.js';

export interface NewAccount {
  username: string;
  fullName: string;
  role: Role;
  password: string;
  pin?: string;
}

// UC-G02 Quản lý tài khoản, vai trò. Chỉ quản ca (AccountPolicy). Không xóa tài khoản (A3).
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountRepository,
    private readonly credentials: CredentialsService,
    private readonly audit: AuditService,
    private readonly currentShift: CurrentShift,
  ) {}

  list() {
    return this.accounts.list();
  }

  async listSupervisors(onDuty = false) {
    const supervisors = await this.accounts.listSupervisors();
    if (!onDuty) return supervisors;

    // BR-F01, BR-E13: chỉ gợi ý quản ca đã nhận ca. Khi duyệt PIN vẫn kiểm tra lại.
    const shifts = await Promise.all(supervisors.map(({ id }) => this.currentShift.findOpen(id)));
    return supervisors.filter((_, index) => shifts[index] !== null);
  }

  listReceivers(exceptId: number, tx?: DbTx) {
    return this.accounts.listReceivers(exceptId, tx);
  }

  isReceiver(id: number, exceptId: number, tx?: DbTx): Promise<boolean> {
    return this.accounts.isReceiver(id, exceptId, tx);
  }

  // Bước 2–4: mật khẩu và PIN lưu dạng băm (BR-G02).
  async create(actor: AuthUser, input: NewAccount, device?: string) {
    const username = input.username.trim().toLowerCase();
    const passwordHash = await this.credentials.hashSecret(input.password);
    const pinHash = input.pin ? await this.credentials.hashSecret(input.pin) : null;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const a = await this.accounts.create({ username, fullName: input.fullName, role: input.role, passwordHash, pinHash }, tx);
        await this.audit.record({ action: 'ACCOUNT_CREATED', actorId: actor.id, device, target: `account:${a.id}`, after: { username, role: input.role } }, tx);
        return a;
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Tên đăng nhập đã tồn tại'); // A1
      throw e;
    }
  }

  // A2 đổi vai trò, A3 vô hiệu hóa / kích hoạt lại; A6 giữ ít nhất một quản ca hoạt động.
  async update(actor: AuthUser, id: number, input: { fullName?: string; role?: Role; status?: AccountStatus }, device?: string) {
    return this.prisma.$transaction(async (tx) => {
      const activeSupervisors = await this.accounts.lockActiveSupervisors(tx);
      const before = await this.accounts.findById(id, tx);
      if (!before) throw new NotFoundException('Không có tài khoản');
      const losesSupervisor = (input.role && input.role !== 'QUAN_CA') || input.status === 'DISABLED';
      if (losesSupervisor && activeSupervisors.length === 1 && activeSupervisors[0] === id)
        throw new BadRequestException('Đây là tài khoản quản ca hoạt động cuối cùng');

      const after = await this.accounts.update(id, input, tx);
      const changed = (k: 'fullName' | 'role' | 'status') => input[k] !== undefined && input[k] !== before[k];
      // BR-G05: đổi quyền ghi trước/sau.
      if (changed('role'))
        await this.audit.record({ action: 'ROLE_CHANGED', actorId: actor.id, device, target: `account:${id}`, before: { role: before.role }, after: { role: after.role } }, tx);
      if (changed('status'))
        await this.audit.record({ action: 'ACCOUNT_STATUS_CHANGED', actorId: actor.id, device, target: `account:${id}`, before: { status: before.status }, after: { status: after.status } }, tx);
      if (changed('fullName'))
        await this.audit.record({ action: 'ACCOUNT_UPDATED', actorId: actor.id, device, target: `account:${id}`, before: { fullName: before.fullName }, after: { fullName: after.fullName } }, tx);
      return after;
    });
  }

  // A4 mở khóa tạm (số lần sai về 0), A5 đặt lại mật khẩu / PIN (nhật ký không ghi giá trị).
  async reset(actor: AuthUser, id: number, input: { unlock?: boolean; password?: string; pin?: string }, device?: string) {
    const data = {
      ...(input.unlock ? { failedAttempts: 0, lockedUntil: null } : {}),
      ...(input.password ? { passwordHash: await this.credentials.hashSecret(input.password) } : {}),
      ...(input.pin ? { pinHash: await this.credentials.hashSecret(input.pin) } : {}),
    };
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.accounts.findById(id, tx))) throw new NotFoundException('Không có tài khoản');
      const a = await this.accounts.update(id, data, tx);
      const what = [input.unlock && 'unlock', input.password && 'password', input.pin && 'pin'].filter(Boolean);
      await this.audit.record({ action: 'ACCOUNT_RESET', actorId: actor.id, device, target: `account:${id}`, after: { reset: what as string[] } }, tx);
      return a;
    });
  }
}
