import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import type { Account, AccountStatus, Prisma, Role } from '../generated/prisma/client.js';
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

  findById(id: number, db: DbTx = this.prisma): Promise<Account | null> {
    return db.account.findUnique({ where: { id } });
  }

  // UC-G02 bước 1: danh sách tài khoản, không trả bản băm.
  list() {
    return this.prisma.account.findMany({
      orderBy: { id: 'asc' },
      select: { ...publicFields, status: true, lockedUntil: true, createdAt: true, pinHash: true },
    }).then((rows) => rows.map(({ pinHash, ...a }) => ({ ...a, hasPin: !!pinHash })));
  }

  listSupervisors() {
    return this.prisma.account.findMany({
      where: { role: 'QUAN_CA', status: 'ACTIVE', pinHash: { not: null } },
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true },
    });
  }

  listReceivers(exceptId: number, db: DbTx = this.prisma) {
    return db.account.findMany({
      where: receiverWhere(exceptId),
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, role: true },
    });
  }

  async isReceiver(id: number, exceptId: number, db: DbTx = this.prisma): Promise<boolean> {
    return (await db.account.count({ where: { AND: [receiverWhere(exceptId), { id }] } })) > 0;
  }

  create(data: { username: string; fullName: string; role: Role; passwordHash: string; pinHash: string | null }, tx: DbTx) {
    return tx.account.create({ data, select: publicFields });
  }

  update(id: number, data: { fullName?: string; role?: Role; status?: AccountStatus; passwordHash?: string; pinHash?: string; failedAttempts?: number; lockedUntil?: null }, tx: DbTx) {
    return tx.account.update({ where: { id }, data, select: { ...publicFields, status: true } });
  }

  // UC-G02 A6: khóa các tài khoản quản ca đang hoạt động để hai quản ca không cùng tự hạ quyền.
  async lockActiveSupervisors(tx: DbTx): Promise<number[]> {
    const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM account WHERE role = 'QUAN_CA' AND status = 'ACTIVE' ORDER BY id FOR UPDATE`;
    return rows.map((r) => r.id);
  }
}

// Người nhận bàn giao được: tài khoản hoạt động, phục vụ hoặc quản ca, khác người gửi (UC-F01 A1).
const receiverWhere = (exceptId: number): Prisma.AccountWhereInput =>
  ({ status: 'ACTIVE', role: { in: ['PHUC_VU', 'QUAN_CA'] }, id: { not: exceptId } });
