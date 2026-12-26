import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { DomainEventBus } from '../common/domain-event.bus.js';
import { isUniqueViolation, PrismaService } from '../common/prisma.service.js';
import { ReservationService } from '../reservation/reservation.service.js';
import { SessionClosingRepository } from './session-closing.repository.js';
import { SessionTransferRepository } from './session-transfer.repository.js';

// BR-G05: lý do chuyển bàn chọn từ danh sách; chọn "khác" thì phải nhập ghi chú.
export const TRANSFER_REASON_LABELS = {
  CUSTOMER_CHANGED_MIND: 'khách đổi ý',
  PARTY_GREW: 'khách đông thêm',
  TABLE_NOISY_OR_BROKEN: 'bàn ồn hoặc hỏng',
  RECORDING_MISTAKE: 'nhầm khi ghi',
  OTHER: 'khác',
} as const;
export type TransferReason = keyof typeof TRANSFER_REASON_LABELS;

export interface TransferInput {
  fromTableId: number;
  toTableId: number;
  reason: TransferReason;
  note?: string;
}

export interface TransferResult {
  sessionId: number;
  fromTableId: number;
  toTableId: number;
  toTableCode: string;
}

// Chuyển bàn (UC-D01): phiên đổi từ bàn nguồn sang bàn đích, giữ nguyên order.
@Injectable()
export class SessionTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionLocks: SessionClosingRepository,
    private readonly links: SessionTransferRepository,
    private readonly tables: TableService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly events: DomainEventBus,
    private readonly currentShift: CurrentShift,
    private readonly reservations: ReservationService,
  ) {}

  async transfer(sessionId: number, input: TransferInput, user: AuthUser, device?: string): Promise<TransferResult> {
    if (input.fromTableId === input.toTableId) throw new BadRequestException('Bàn đích phải khác bàn nguồn');
    if (input.reason === 'OTHER' && !input.note?.trim()) {
      throw new BadRequestException('Chọn "khác" thì phải nhập ghi chú (BR-G05)');
    }
    const changedAt = this.clock.now(); // BR-G10: giờ máy chủ
    const label = TRANSFER_REASON_LABELS[input.reason];

    let result: TransferResult;
    let openCodes: string[] = [];
    try {
      result = await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx); // BR-F01
        const session = await this.sessionLocks.lockById(sessionId, tx);
        if (!session) throw new NotFoundException('Phiên phục vụ không tồn tại');
        // A6: phiên đã đóng hoặc bàn không thuộc phiên thì không chuyển. Phiên Đã thanh toán vẫn chuyển được (BR-D01).
        if (session.status === 'CLOSED') throw new ConflictException('Phiên đã đóng, không chuyển bàn được');
        if (!(await this.links.hasOpenTable(sessionId, input.fromTableId, tx))) {
          throw new ConflictException('Bàn nguồn không thuộc phiên này');
        }
        const [toTableCode = ''] = await this.tables.occupy([input.toTableId], tx); // BR-D01, BR-D09: bàn đích phải Trống
        await this.reservations.assertNotHeld([input.toTableId], tx); // BR-A04: kiểm sau khi khóa bàn đích
        const [fromTableCode = ''] = await this.tables.release([input.fromTableId], tx); // BR-D01: bàn cũ sang Chờ dọn
        await this.links.moveTable(sessionId, input.fromTableId, input.toTableId, changedAt, tx); // BR-D02
        openCodes = await this.links.openCodes(sessionId, tx);
        await this.audit.record(
          {
            action: 'SESSION_TABLE_TRANSFERRED',
            actorId: user.id,
            device,
            target: `session:${sessionId}`,
            before: { tableId: input.fromTableId, tableCode: fromTableCode },
            after: { tableId: input.toTableId, tableCode: toTableCode },
            reason: input.note ? `${label}: ${input.note}` : label,
          },
          tx,
        ); // BR-G05
        return { sessionId, fromTableId: input.fromTableId, toTableId: input.toTableId, toTableCode };
      });
    } catch (error) {
      // A4, BR-D09: chỉ mục duy nhất là lớp chặn cuối khi hai nhân viên cùng chuyển vào một bàn.
      if (isUniqueViolation(error)) {
        throw new ConflictException('Bàn đích vừa được người khác dùng, vui lòng chọn lại (BR-D09)');
      }
      throw error;
    }

    // BR-D02: báo vị trí mới cho bếp/quầy sau khi giao dịch đã commit.
    this.events.publish('session.table_changed', {
      sessionId,
      fromTableIds: [input.fromTableId],
      toTableIds: [input.toTableId],
      toTableCodes: openCodes,
      changedAt,
    });
    return result;
  }
}
