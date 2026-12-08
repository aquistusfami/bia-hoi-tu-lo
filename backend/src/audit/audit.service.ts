import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

export interface AuditEntry {
  action: string;
  actorId?: number;
  approverId?: number; // BR-G04: người duyệt ghi riêng với người thực hiện
  device?: string;
  target?: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  reason?: string;
}

// BR-G05: nhật ký chỉ ghi thêm. Service chỉ có record(); CSDL có trigger chặn UPDATE/DELETE.
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: DbTx): Promise<void> {
    await this.prisma.client(tx).auditLog.create({ data: entry });
  }
}
