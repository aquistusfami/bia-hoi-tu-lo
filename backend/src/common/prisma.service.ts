import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

// Giao dịch mở ở ranh giới use case, truyền xuống repository/service khác để ghi chung một giao dịch.
export type DbTx = Prisma.TransactionClient;

// Một PrismaClient cho cả ứng dụng (mỗi client một pool kết nối).
// Mỗi module chỉ đọc/ghi bảng của mình qua repository riêng.
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' }) });
  }

  // Dùng tx nếu đang ở trong giao dịch, ngược lại dùng kết nối mặc định.
  client(tx?: DbTx): PrismaService | DbTx {
    return tx ?? this;
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

// Kiểm tra lỗi trùng khóa duy nhất của PostgreSQL/Prisma (P2002) cho BR-B06, BR-E12.
export function isUniqueViolation(error: unknown, field?: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  if (!field) return true;
  const target = error.meta?.target;
  return Array.isArray(target) ? target.includes(field) : typeof target === 'string' && target.includes(field);
}
