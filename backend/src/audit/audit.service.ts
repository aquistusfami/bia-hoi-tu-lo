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

  // Truyền tx để nhật ký ghi cùng giao dịch với thao tác nghiệp vụ.
  async record(entry: AuditEntry, tx: DbTx = this.prisma): Promise<void> {
    await tx.auditLog.create({ data: entry });
  }

  // UC-F02/F03 A5: lần gửi chốt mới thay thế lý do từ chối của lần trước.
  async shiftRejection(shiftId: number) {
    const last = await this.prisma.auditLog.findFirst({
      where: { target: `shift:${shiftId}`, action: { in: ['SHIFT_CLOSURE_REJECTED', 'CASH_CLOSING_SUBMITTED', 'SHIFT_CLOSED'] } },
      orderBy: { id: 'desc' },
      select: { action: true, reason: true },
    });
    return last?.action === 'SHIFT_CLOSURE_REJECTED' ? last.reason : null;
  }

  // BR-F08: các phần đã hủy hoặc miễn trong khoảng thời gian ca tại quán.
  async itemAdjustments(from: Date, until: Date, db: DbTx = this.prisma) {
    const rows = await db.auditLog.findMany({
      where: {
        at: { gte: from, lt: until },
        action: { in: ['CANCEL_CONFIRMED', 'CANCEL_APPROVED', 'ITEM_WAIVED'] },
      },
      select: { id: true, at: true, target: true, action: true, reason: true, after: true },
      orderBy: { id: 'asc' },
    });
    return rows.map(({ id, after, reason, ...row }) => {
      const quantity = after && typeof after === 'object' && !Array.isArray(after) ? after.quantity : null;
      return {
        ...row,
        id: String(id),
        quantity: typeof quantity === 'number' ? quantity : null,
        reason: reason ? maskPhones(reason) : null,
      };
    });
  }

  // UC-G05: lọc nhật ký, mới nhất trước, theo trang. Chỉ đọc.
  async search(f: AuditFilter) {
    const where: Prisma.AuditLogWhereInput = {
      at: { gte: f.from, lte: f.to },
      ...(f.staffId ? { OR: [{ actorId: f.staffId }, { approverId: f.staffId }] } : {}),
      ...(f.action ? { action: f.action } : {}),
      ...(f.target ? { target: { contains: f.target } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, orderBy: { id: 'desc' }, skip: (f.page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    ]);
    // BR-G06: số điện thoại khách hiện dạng che.
    const items = rows.map((r) => JSON.parse(maskPhones(JSON.stringify({ ...r, id: String(r.id) }))) as Omit<typeof r, 'id'> & { id: string });
    return { total, page: f.page, pageSize: PAGE_SIZE, items };
  }

  async actions(): Promise<string[]> {
    const rows = await this.prisma.auditLog.findMany({ distinct: ['action'], select: { action: true }, orderBy: { action: 'asc' } });
    return rows.map((r) => r.action);
  }
}

export interface AuditFilter {
  from?: Date;
  to?: Date;
  staffId?: number; // người thực hiện hoặc người duyệt
  action?: string;
  target?: string; // đối tượng, ví dụ "session:12", "invoice:"
  page: number;
}

const PAGE_SIZE = 50;

// Che số điện thoại Việt Nam (0xxxxxxxxx, +84xxxxxxxxx): giữ 3 số đầu, 3 số cuối.
export const maskPhones = (s: string) =>
  s.replace(/(?<!\d)(?:\+84|0)\d{8,10}(?!\d)/g, (m) => m.slice(0, 3) + '*'.repeat(m.length - 6) + m.slice(-3));
