import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ClockService } from '../common/clock.service.js';
import { ParamService } from '../common/param.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { PaymentService } from '../payment/payment.service.js';
import { ShiftRepository } from './shift.repository.js';

// UC-F03 Chốt ca thu ngân, đối soát tiền (NV30). Duyệt / từ chối dùng chung HandoverService.approve/reject.
@Injectable()
export class CashClosingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shifts: ShiftRepository,
    private readonly payments: PaymentService,
    private readonly params: ParamService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  private async threshold() {
    return (await this.params.get<{ amount: number }>('P09')).amount;
  }

  // Bước 2–3: sổ thu từng phương thức (BR-F06) và báo cáo chốt ca (BR-F08); A3 cảnh báo chuyển khoản chờ xác nhận.
  async preview(user: AuthUser, tx?: DbTx) {
    if (user.role !== 'THU_NGAN') throw new ForbiddenException('Chỉ thu ngân chốt ca');
    const shift = await this.shifts.findOpenByStaff(user.id, tx);
    if (!shift) throw new ForbiddenException('Bạn chưa nhận ca'); // BR-F01
    const ledger = await this.payments.getShiftLedger({ id: shift.id }, tx);
    const itemAdjustments = await this.audit.itemAdjustments(shift.startedAt, this.clock.now(), tx);
    return { shiftId: shift.id, itemAdjustments, ...ledger, diffThreshold: await this.threshold() };
  }

  // Bước 4–6: nhập tiền mặt thực đếm, tính chênh lệch = thực đếm − sổ sách (BR-F06), lưu, ca sang Đã bàn giao chờ duyệt.
  async submit(user: AuthUser, countedCash: number, explanation: string | undefined, device?: string) {
    if (user.role !== 'THU_NGAN') throw new ForbiddenException('Chỉ thu ngân chốt ca');
    return this.prisma.$transaction(async (tx) => {
      const shift = await this.shifts.lockOpenByStaff(user.id, tx);
      if (!shift) throw new ForbiddenException('Bạn chưa nhận ca');
      if (shift.status !== 'OPEN') throw new ConflictException('Ca đã gửi chốt');
      const ledger = await this.payments.getShiftLedger({ id: shift.id }, tx);
      const difference = countedCash - ledger.byMethod.CASH;
      const limit = await this.threshold();
      // BR-F07, A2: vượt P09 bắt buộc giải trình, quản ca xác nhận khi duyệt.
      if (Math.abs(difference) > limit && !explanation)
        throw new BadRequestException(`Chênh lệch ${difference.toLocaleString('vi-VN')}đ vượt ${limit.toLocaleString('vi-VN')}đ, phải nhập giải trình (BR-F07)`);

      const now = this.clock.now();
      await this.shifts.saveCashClosing({ shiftId: shift.id, countedCash, explanation: explanation ?? null, createdAt: now }, tx);
      await this.shifts.markHandedOver(shift.id, now, tx);
      // BR-F07: mọi chênh lệch ≠ 0 đều ghi nhận, kể cả dương.
      await this.audit.record(
        {
          action: 'CASH_CLOSING_SUBMITTED',
          actorId: user.id,
          device,
          target: `shift:${shift.id}`,
          after: { countedCash, ledger: ledger.byMethod, difference, pendingTransfers: ledger.pendingTransfers.length },
          reason: explanation,
        },
        tx,
      );
      return { shiftId: shift.id, countedCash, cashLedger: ledger.byMethod.CASH, difference, overThreshold: Math.abs(difference) > limit };
    });
  }

  // Quản ca xem bản chốt kèm sổ thu khi duyệt (bước 7).
  async detail(shiftId: number) {
    const shift = await this.shifts.cashClosingPeriod(shiftId);
    if (!shift?.endedAt) throw new NotFoundException('Không tìm thấy bản chốt ca');
    const itemAdjustments = await this.audit.itemAdjustments(shift.startedAt, shift.endedAt);
    const ledger = await this.payments.getShiftLedger({ id: shiftId, endedAt: shift.endedAt }); // BR-F09: giữ như lúc chốt
    return { itemAdjustments, ...ledger, diffThreshold: await this.threshold() };
  }
}
