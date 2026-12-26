import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import {
  type DbTx,
  isUniqueViolation,
  PrismaService,
} from '../common/prisma.service.js';
import { TableBookingGuard } from '../common/table-booking.guard.js';
import {
  type TableData,
  TableAdminRepository,
} from './table-admin.repository.js';
import { statusLabel } from './table-state.js';
import { TableRepository } from './table.repository.js';

export interface TableChange extends Partial<TableData> {
  status?: 'AVAILABLE' | 'OUT_OF_SERVICE';
}

// UC-G03 phần khu vực và bàn (#105). Không có thao tác xóa: phiên, hóa đơn, lượt đặt trỏ tới bàn.
@Injectable()
export class TableAdminService {
  constructor(
    private readonly admin: TableAdminRepository,
    private readonly tables: TableRepository,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly bookings: TableBookingGuard,
  ) {}

  createArea(user: AuthUser, name: string, device?: string) {
    return this.write('Tên khu vực đã tồn tại', async (tx) => {
      const area = await this.admin.createArea(name, tx);
      await this.log(
        'AREA_CREATED',
        user,
        `area:${area.id}`,
        device,
        tx,
        undefined,
        { name },
      );
      return area;
    });
  }

  renameArea(user: AuthUser, id: number, name: string, device?: string) {
    return this.write('Tên khu vực đã tồn tại', async (tx) => {
      const before = await this.admin.findArea(id, tx);
      if (!before) throw new NotFoundException('Khu vực không tồn tại');
      const area = await this.admin.updateArea(id, name, tx);
      await this.log(
        'AREA_UPDATED',
        user,
        `area:${id}`,
        device,
        tx,
        { name: before.name },
        { name },
      );
      return area;
    });
  }

  createTable(user: AuthUser, data: TableData, device?: string) {
    return this.write('Mã bàn đã tồn tại', async (tx) => {
      await this.requireArea(data.areaId, tx);
      const table = await this.admin.createTable(data, tx);
      await this.log(
        'TABLE_CREATED',
        user,
        `table:${table.id}`,
        device,
        tx,
        undefined,
        { ...data },
      );
      return table;
    });
  }

  updateTable(
    user: AuthUser,
    id: number,
    change: TableChange,
    device?: string,
  ) {
    return this.write('Mã bàn đã tồn tại', async (tx) => {
      // Khóa hàng để không đua với mở phiên, chuyển bàn (BR-A10).
      await this.tables.lockByIds([id], tx);
      const before = await this.admin.findTable(id, tx);
      if (!before) throw new NotFoundException('Bàn không tồn tại');

      const { status, ...data } = change;
      // Ca của phục vụ gán theo khu vực (BR-F02) nên không đổi khu vực của bàn đang có khách.
      if (data.areaId !== undefined && data.areaId !== before.areaId) {
        if (before.status === 'OCCUPIED')
          throw new ConflictException(
            `Bàn ${before.code} đang có khách, không đổi khu vực được`,
          );
        await this.requireArea(data.areaId, tx);
      }
      // Ngừng sử dụng / dùng lại: chỉ giữa Trống và Ngừng sử dụng.
      const toggled = status !== undefined && status !== before.status;
      if (
        toggled &&
        before.status !== 'AVAILABLE' &&
        before.status !== 'OUT_OF_SERVICE'
      )
        throw new ConflictException(
          status === 'OUT_OF_SERVICE'
            ? `Bàn ${before.code} đang ${statusLabel[before.status]}, chỉ bàn Trống mới ngừng sử dụng được`
            : `Bàn ${before.code} đang ${statusLabel[before.status]}, chỉ bàn Ngừng sử dụng mới dùng lại được ở đây`,
        );

      // BR-A13: ngừng bàn còn lượt đặt thì đến giờ không nhận được khách.
      if (toggled && status === 'OUT_OF_SERVICE')
        await this.bookings.assertNoBooking(id, tx);

      if (toggled) await this.tables.setStatus([id], status, tx);
      const table = await this.admin.updateTable(id, data, tx);
      await this.log(
        'TABLE_UPDATED',
        user,
        `table:${id}`,
        device,
        tx,
        {
          code: before.code,
          capacity: before.capacity,
          areaId: before.areaId,
          status: before.status,
        },
        {
          code: table.code,
          capacity: table.capacity,
          areaId: table.areaId,
          status: table.status,
        },
      );
      return table;
    });
  }

  private async requireArea(id: number, tx: DbTx) {
    if (!(await this.admin.findArea(id, tx)))
      throw new NotFoundException('Khu vực không tồn tại');
  }

  // Một giao dịch cho thay đổi và nhật ký (BR-G05); trùng tên hoặc mã thì 409.
  private async write<T>(
    duplicate: string,
    run: (tx: DbTx) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(run);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException(duplicate);
      throw e;
    }
  }

  private log(
    action: string,
    user: AuthUser,
    target: string,
    device: string | undefined,
    tx: DbTx,
    before?: Record<string, string | number>,
    after?: Record<string, string | number>,
  ) {
    return this.audit.record(
      { action, actorId: user.id, device, target, before, after },
      tx,
    );
  }
}
