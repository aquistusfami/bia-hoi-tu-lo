import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

// Tham số P (docs/02) lưu trong bảng param, đọc qua đây; sửa tham số (UC-G03) chỉ quản ca/quản lý (BR-G09).
@Injectable()
export class ParamService {
  constructor(private readonly prisma: PrismaService) {}

  async get<T>(code: string): Promise<T> {
    const row = await this.prisma.param.findUnique({ where: { code } });
    if (!row) throw new NotFoundException(`Chưa có tham số ${code}`);
    return row.value as T;
  }
}

// P11: nhập sai 5 lần → khóa tài khoản 15 phút.
export interface LockoutParam {
  maxAttempts: number;
  lockMinutes: number;
}
