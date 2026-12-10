import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from './prisma.service.js';

// Tham số P (docs/02) lưu trong bảng param, đọc qua đây; sửa tham số (UC-G03) chỉ quản ca/quản lý (BR-G09).
@Injectable()
export class ParamService {
  constructor(private readonly prisma: PrismaService) {}

  async get<T>(code: string): Promise<T> {
    const row = await this.prisma.param.findUnique({ where: { code } });
    if (!row) throw new NotFoundException(`Chưa có tham số ${code}`);
    return row.value as T;
  }

  list() {
    return this.prisma.param.findMany({ orderBy: { code: 'asc' } });
  }

  // UC-G03: khóa hàng tham số trong giao dịch sửa; kiểm giá trị và ghi nhật ký ở catalog (ParamAdminService).
  async lockForUpdate(code: string, tx: DbTx) {
    await tx.$queryRaw`SELECT code FROM param WHERE code = ${code} FOR UPDATE`;
    return tx.param.findUnique({ where: { code } });
  }

  write(code: string, value: Prisma.InputJsonValue, tx: DbTx) {
    return tx.param.update({ where: { code }, data: { value } });
  }
}

// P11: nhập sai 5 lần → khóa tài khoản 15 phút.
export interface LockoutParam {
  maxAttempts: number;
  lockMinutes: number;
}
