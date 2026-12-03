import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import type { Account } from '../generated/prisma/client.js';
import type { AuthUser } from './auth-user.js';

const publicFields = { id: true, username: true, fullName: true, role: true } as const;

// Chỉ repository này chạm bảng account; bản băm không ra khỏi module auth.
@Injectable()
export class AccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUsername(username: string): Promise<Account | null> {
    return this.prisma.account.findUnique({ where: { username } });
  }

  // Tải lại mỗi request: tài khoản bị vô hiệu hóa hay đổi vai trò có hiệu lực ngay.
  findActiveUser(id: number): Promise<AuthUser | null> {
    return this.prisma.account.findFirst({ where: { id, status: 'ACTIVE' }, select: publicFields });
  }

  // Tăng bộ đếm ngay trong CSDL để hai thiết bị cùng sai không ghi đè nhau.
  incrementFailures(id: number): Promise<Account> {
    return this.prisma.account.update({ where: { id }, data: { failedAttempts: { increment: 1 } } });
  }

  lock(id: number, until: Date): Promise<Account> {
    return this.prisma.account.update({ where: { id }, data: { failedAttempts: 0, lockedUntil: until } });
  }

  resetFailures(id: number): Promise<Account> {
    return this.prisma.account.update({ where: { id }, data: { failedAttempts: 0, lockedUntil: null } });
  }
}
