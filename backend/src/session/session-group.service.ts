import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { DomainEventBus } from '../common/domain-event.bus.js';
import { isUniqueViolation, type DbTx, PrismaService } from '../common/prisma.service.js';
import type { SessionStatus } from '../generated/prisma/client.js';
import { ReservationService } from '../reservation/reservation.service.js';
import { SessionGroupRepository } from './session-group.repository.js';
import { TRANSFER_REASON_LABELS, type TransferReason } from './session-transfer.service.js';

export interface AttachTablesInput {
  tableIds: number[];
  reason: TransferReason;
  note?: string;
}

export interface AttachTablesResult {
  sessionId: number;
  tableIds: number[];
  tableCodes: string[];
}

/** Kết quả chuyển dữ liệu của phiên bị gộp sang phiên còn lại, dùng để ghi nhật ký và báo sơ đồ bàn. */
export interface MergeMove {
  movedTableIds: number[];
  movedTableCodes: string[];
  intoTableIdsBefore: number[];
  intoTableIds: number[];
  intoTableCodes: string[];
  orderCount: number;
  movedGuestCount: number; // số khách của phiên bị gộp
  guestCount: number; // số khách của phiên còn lại sau khi cộng
}

// Ghép thêm bàn (UC-D02) và phần dữ liệu phiên khi gộp (UC-D02 A1). Không đụng bảng của module payment.
@Injectable()
export class SessionGroupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groups: SessionGroupRepository,
    private readonly tables: TableService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly events: DomainEventBus,
    private readonly currentShift: CurrentShift,
    private readonly reservations: ReservationService,
  ) {}

  async attachTables(
    sessionId: number,
    input: AttachTablesInput,
    user: AuthUser,
    device?: string,
  ): Promise<AttachTablesResult> {
    if (input.reason === 'OTHER' && !input.note?.trim()) {
      throw new BadRequestException('Chọn "khác" thì phải nhập ghi chú');
    }
    const tableIds = [...new Set(input.tableIds)].sort((a, b) => a - b);
    const changedAt = this.clock.now(); // BR-G10: giờ máy chủ
    const label = TRANSFER_REASON_LABELS[input.reason];

    let tableCodes: string[];
    let openCodes: string[] = [];
    try {
      tableCodes = await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx); // BR-F01
        const [session] = await this.groups.lockByIds([sessionId], tx);
        if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
        // BR-D03: phiên Đã thanh toán nhưng khách chưa rời vẫn ghép thêm bàn được.
        if (session.status === 'CLOSED') throw new ConflictException('Phiên đã đóng, không ghép thêm bàn được');
        const codes = await this.tables.occupy(tableIds, tx); // BR-D03: bàn thêm phải Trống
        await this.reservations.assertNotHeld(tableIds, tx); // BR-A04: kiểm sau khi khóa bàn
        await this.groups.attach(sessionId, tableIds, changedAt, tx);
        openCodes = (await this.groups.openTables(sessionId, tx)).map((t) => t.code);
        await this.audit.record(
          {
            action: 'SESSION_TABLES_ATTACHED',
            actorId: user.id,
            device,
            target: `session:${sessionId}`,
            before: { tableIds: [] },
            after: { tableIds, tableCodes: codes },
            reason: input.note ? `${label}: ${input.note}` : label,
          },
          tx,
        ); // BR-G05
        return codes;
      });
    } catch (error) {
      // BR-D09: hai nhân viên cùng ghép một bàn vào hai phiên khác nhau.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Bàn vừa được người khác dùng, vui lòng chọn lại');
      }
      throw error;
    }

    // BR-D02: bếp/quầy thấy vị trí mới sau khi giao dịch đã commit.
    this.events.publish('session.table_changed', {
      sessionId,
      fromTableIds: [],
      toTableIds: tableIds,
      toTableCodes: openCodes,
      changedAt,
    });
    return { sessionId, tableIds, tableCodes };
  }

  lockForMerge(sessionIds: number[], tx: DbTx) {
    return this.groups.lockByIds(sessionIds, tx);
  }

  findSession(sessionId: number, tx: DbTx = this.prisma) {
    return this.groups.findSession(sessionId, tx);
  }

  orderCount(sessionId: number, tx: DbTx = this.prisma) {
    return this.groups.orderCount(sessionId, tx);
  }

  setStatus(sessionId: number, status: SessionStatus, tx: DbTx) {
    return this.groups.setStatus(sessionId, status, tx);
  }

  /**
   * BR-D05: chuyển order, bàn và số khách của phiên bị gộp sang phiên còn lại, đóng phiên bị gộp lý do "đã gộp",
   * tăng lineVersion phiên còn lại (BR-E05). Hóa đơn và khoản đã trả do module payment chuyển.
   */
  async mergeInto(fromSessionId: number, intoSessionId: number, at: Date, tx: DbTx): Promise<MergeMove> {
    const moved = await this.groups.openTables(fromSessionId, tx);
    const intoBefore = await this.groups.openTables(intoSessionId, tx);
    const orderCount = await this.groups.moveOrders(fromSessionId, intoSessionId, tx);
    await this.groups.moveTableLinks(
      fromSessionId,
      intoSessionId,
      moved.map((t) => t.tableId),
      at,
      tx,
    );
    const movedGuestCount = await this.groups.closeMerged(fromSessionId, at, tx);
    const guestCount = await this.groups.addGuests(intoSessionId, movedGuestCount, tx);
    await this.groups.bumpLineVersion(intoSessionId, tx);
    const into = await this.groups.openTables(intoSessionId, tx);
    return {
      movedTableIds: moved.map((t) => t.tableId),
      movedTableCodes: moved.map((t) => t.code),
      intoTableIdsBefore: intoBefore.map((t) => t.tableId),
      intoTableIds: into.map((t) => t.tableId),
      intoTableCodes: into.map((t) => t.code),
      orderCount,
      movedGuestCount,
      guestCount,
    };
  }
}
