import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from '../generated/prisma/client.js';

// Một PrismaClient cho cả ứng dụng (mỗi client một pool kết nối).
// Mỗi module chỉ đọc/ghi bảng của mình qua repository riêng.
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor() {
    super({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

// Giao dịch mở ở ranh giới use case, truyền xuống repository/service khác để ghi chung một giao dịch.
export type DbTx = Prisma.TransactionClient;
