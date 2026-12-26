import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { BilledLineGuard } from '../common/billed-line.guard.js';
import { ClockService } from '../common/clock.service.js';
import { CurrentShift } from '../common/current-shift.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import type { SessionStatus } from '../generated/prisma/client.js';
import { findLineLockingSession } from './lock-line.js';
import { applyWaive } from './cancel-quantities.js';
import type {
  LinkReplacementInput,
  MisservedTransferInput,
} from './line-replacement.schemas.js';
import { LineQuantityError } from './line-quantities.js';
import { OrderRepository } from './order.repository.js';
import {
  type LockedLine,
  ServiceLineRepository,
} from './service-line.repository.js';
import { SessionRepository } from './session.repository.js';

// UC-C02 bước 7, A7, A8 (docs/dac-ta/nhom-c.md): liên kết dòng mới với dòng cũ (BR-C05) và chuyển phần
// mang nhầm đã dùng sang phiên của bàn nhận nhầm (BR-C09). Dòng mới khi đổi món, làm lại vẫn gọi qua
// UC-B01 (OrderService của TV3); ở đây chỉ ghi liên kết, không sửa file của TV3.

/** Phiên còn sửa dòng món được: Đang phục vụ, Chờ thanh toán (như UC-C01, UC-C02). */
const OPEN_SESSION: SessionStatus[] = ['SERVING', 'AWAITING_PAYMENT'];

/** Lý do ghi nhật ký khi chuyển phần mang nhầm (BR-C06). */
const MISSERVED = 'Phục vụ nhầm';

export interface LinkResult {
  lineId: number;
  replacesId: number;
  sessionId: number;
}

export interface MisservedTransferResult {
  sourceLineId: number;
  sourceSessionId: number;
  /** Số được miễn mới của dòng gốc: phiên đúng không trả phần đã chuyển. */
  qtyWaived: number;
  /** Phiên bản mới của dòng gốc. */
  version: number;
  newLineId: number;
  targetSessionId: number;
  quantity: number;
}

const conflict = (code: string, message: string) =>
  new ConflictException({ code, message });
const badRequest = (code: string, message: string) =>
  new BadRequestException({ code, message });
const lineChanged = () =>
  conflict('LINE_CHANGED', 'Dòng món vừa thay đổi, tải lại danh sách');

const tableCodes = (line: LockedLine) =>
  line.order.session.tables.map((t) => t.table.code).join(', ');

@Injectable()
export class LineReplacementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lines: ServiceLineRepository,
    private readonly orders: OrderRepository,
    private readonly sessions: SessionRepository,
    private readonly billedLines: BilledLineGuard,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
    private readonly gateway: RealtimeGateway,
    private readonly currentShift: CurrentShift,
  ) {}

  /**
   * POST /order-lines/{id}/replaces (BR-C05): dòng {id} thay cho dòng replacesId (đổi món, làm lại).
   * Hai dòng cùng phiên, dòng mới gọi sau dòng cũ, dòng cũ đã có phần hủy hoặc được miễn;
   * mỗi dòng mới chỉ thay cho một dòng cũ. Không đổi số lượng nên không tăng version hay lineVersion.
   */
  async link(
    user: AuthUser,
    lineId: number,
    input: LinkReplacementInput,
    device?: string,
  ): Promise<LinkResult> {
    if (input.replacesId === lineId)
      throw badRequest('INVALID_LINK', 'Dòng món không thể thay cho chính nó');

    const result = await this.prisma.$transaction(async (tx) => {
      await this.currentShift.require(user.id, tx); // BR-F01
      const line = await this.lockOpenLine(lineId, tx);
      const old = await this.orders.findLineWithOrder(input.replacesId, tx);
      if (!old) throw new NotFoundException('Không tìm thấy dòng món cũ');
      if (old.order.sessionId !== line.order.sessionId)
        throw badRequest(
          'DIFFERENT_SESSION',
          'Dòng cũ và dòng mới phải cùng phiên; mang nhầm sang bàn khác thì dùng chuyển phần đã dùng',
        );
      if (old.id > line.id)
        throw badRequest('INVALID_LINK', 'Dòng mới phải được gọi sau dòng cũ');
      if (old.qtyCancelled + old.qtyWaived === 0)
        throw badRequest(
          'NOT_REPLACEABLE',
          'Dòng cũ chưa hủy hay miễn tiền phần nào: hủy hoặc miễn tiền trước rồi mới liên kết',
        );
      if (line.replacesId !== null) throw this.alreadyLinked();
      if ((await this.lines.linkReplacement(line.id, old.id, tx)) === 0)
        throw this.alreadyLinked();

      await this.audit.record(
        {
          action: 'LINE_LINKED',
          actorId: user.id,
          device,
          target: `order_line:${line.id}`,
          before: { replacesId: null },
          after: { replacesId: old.id },
        },
        tx,
      );
      return {
        lineId: line.id,
        replacesId: old.id,
        sessionId: line.order.sessionId,
      };
    });

    this.gateway.emitToRoom(
      `session:${result.sessionId}`,
      'line.linked',
      result,
    );
    return result;
  }

  /**
   * POST /order-lines/{id}/misserved-transfer (UC-C02 A8, BR-C09): bàn nhận nhầm đã dùng và đồng ý trả.
   * Một giao dịch: dòng gốc cộng quantity vào số được miễn (phiên đúng không trả phần này; số đã làm,
   * đã phục vụ giữ nguyên theo quyết định A8 ở docs/dac-ta/nhom-c.md); phiên nhận nhầm thêm một order đã gửi
   * gồm một dòng Đã phục vụ, cùng món, cùng giá, replacesId trỏ dòng gốc (BR-C05).
   * Không cần PIN quản ca: BR-C09 chỉ bắt duyệt khi miễn tiền thật (bàn nhầm không trả, BR-C10);
   * nhật ký ghi mã riêng ITEM_MISSERVED_TRANSFERRED để báo cáo chốt ca không tính là thất thu (BR-F08).
   */
  async transferMisserved(
    user: AuthUser,
    lineId: number,
    input: MisservedTransferInput,
    device?: string,
  ): Promise<MisservedTransferResult> {
    const { result, sourceQr, targetQr, status, qtyServed } =
      await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx); // BR-F01
        const line = await this.lockOpenLine(lineId, tx, input.targetSessionId);
        if (line.version !== input.version) throw lineChanged();
        const sourceSessionId = line.order.sessionId;
        if (input.targetSessionId === sourceSessionId)
          throw badRequest(
            'SAME_SESSION',
            'Bàn nhận nhầm phải là phiên khác với phiên của dòng món',
          );

        const target = await this.sessions.findByIdForUpdate(
          input.targetSessionId,
          tx,
        );
        if (!target)
          throw new NotFoundException('Không tìm thấy phiên của bàn nhận nhầm');
        if (!OPEN_SESSION.includes(target.status))
          throw conflict(
            'TARGET_SESSION_NOT_OPEN',
            'Phiên của bàn nhận nhầm đã thanh toán hoặc đã đóng; dùng miễn tiền (quản ca duyệt)',
          );
        await this.assertNotBilled(line.id, tx); // BR-E08

        let qtyWaived: number;
        try {
          qtyWaived = applyWaive(line, input.quantity); // ≤ đã phục vụ − đã trả − đã miễn
        } catch (e) {
          if (e instanceof LineQuantityError)
            throw badRequest(
              'INVALID_TRANSFER_QUANTITY',
              e.message.replace('miễn tiền', 'chuyển'),
            );
          throw e;
        }
        const count = await this.lines.updateCounts(
          line.id,
          line.version,
          { qtyWaived },
          tx,
        );
        if (count === 0) throw lineChanged();

        const now = this.clock.now();
        const from = tableCodes(line);
        const newLineId = await this.lines.createMisservedLine(
          {
            sessionId: target.id,
            actorId: user.id,
            at: now,
            saleUnitId: line.saleUnitId,
            unitPrice: line.unitPrice, // cùng giá đã chốt (BR-B02)
            quantity: input.quantity,
            replacesId: line.id,
            note: `Mang nhầm từ bàn ${from || '?'}`,
          },
          tx,
        );
        await this.sessions.bumpLineVersion(sourceSessionId, tx); // BR-E05
        await this.sessions.bumpLineVersion(target.id, tx);
        await this.sessions.clearItemsChecked(target.id, tx); // BR-E02: bàn nhận nhầm có thêm món
        await this.audit.record(
          {
            action: 'ITEM_MISSERVED_TRANSFERRED',
            actorId: user.id,
            device,
            target: `order_line:${line.id}`,
            before: { sessionId: sourceSessionId, qtyWaived: line.qtyWaived },
            after: {
              qtyWaived,
              quantity: input.quantity,
              toSessionId: target.id,
              toTables: target.tables.map((t) => t.table.code),
              newLineId,
            },
            reason: input.note ? `${MISSERVED}: ${input.note}` : MISSERVED, // BR-C06
          },
          tx,
        );
        return {
          result: {
            sourceLineId: line.id,
            sourceSessionId,
            qtyWaived,
            version: line.version + 1,
            newLineId,
            targetSessionId: target.id,
            quantity: input.quantity,
          },
          sourceQr: line.order.session.qrToken,
          targetQr: target.qrToken,
          status: line.status,
          qtyServed: line.qtyServed,
        };
      });

    // Sau commit: màn phục vụ, hủy món của hai phiên tải lại; trang QR không có thông tin cá nhân (BR-B12).
    this.gateway.emitToRoom(
      `session:${result.sourceSessionId}`,
      'line.waived',
      {
        lineId: result.sourceLineId,
        sessionId: result.sourceSessionId,
        qtyWaived: result.qtyWaived,
        version: result.version,
      },
    );
    this.gateway.emitToRoom(
      `session:${result.targetSessionId}`,
      'line.served',
      { lineId: result.newLineId, sessionId: result.targetSessionId },
    );
    this.gateway.notifyQr(sourceQr, 'line.status_changed', {
      lineId: result.sourceLineId,
      status,
      qtyServed,
    });
    this.gateway.notifyQr(targetQr, 'order.sent', {
      lineId: result.newLineId,
    });
    return result;
  }

  /** Khóa dòng món (SELECT … FOR UPDATE của TV3), phiên phải còn phục vụ. */
  private async lockOpenLine(
    lineId: number,
    tx: DbTx,
    otherSessionId?: number,
  ): Promise<LockedLine> {
    const line = await findLineLockingSession(
      this.orders,
      this.sessions,
      lineId,
      tx,
      otherSessionId,
    );
    if (!line) throw new NotFoundException('Không tìm thấy dòng món');
    if (!OPEN_SESSION.includes(line.order.session.status))
      throw conflict(
        'SESSION_NOT_OPEN',
        'Phiên đã thanh toán hoặc đã đóng, không sửa dòng món được',
      );
    return line;
  }

  private async assertNotBilled(lineId: number, tx: DbTx): Promise<void> {
    if ((await this.billedLines.lockedLineIds([lineId], tx)).includes(lineId))
      throw conflict(
        'LINE_BILLED',
        'Dòng món thuộc hóa đơn đã thu tiền hoặc đang chờ xác nhận chuyển khoản, không chuyển được; dùng giảm giá (BR-E13)',
      );
  }

  private alreadyLinked() {
    return conflict(
      'ALREADY_LINKED',
      'Dòng mới đã được liên kết với một dòng cũ',
    );
  }
}
