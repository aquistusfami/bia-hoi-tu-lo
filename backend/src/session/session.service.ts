import { Injectable } from '@nestjs/common';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

// Service export cho module khác gọi (kiến trúc gói: shift ..> session).
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  // BR-F02: phiên chưa đóng có bàn (đang gắn) trong các khu vực chuyển phụ trách sang người nhận ca.
  // BR-F03: chỉ đổi người phụ trách, không đổi trạng thái phiên, order hay hóa đơn.
  async transferAssignedStaff(areaIds: number[], toStaffId: number, tx: DbTx = this.prisma): Promise<number> {
    if (!areaIds.length) return 0;
    const { count } = await tx.serviceSession.updateMany({
      where: {
        status: { not: 'CLOSED' },
        tables: { some: { detachedAt: null, table: { areaId: { in: areaIds } } } },
      },
      data: { assignedStaffId: toStaffId },
    });
    return count;
  }
}
