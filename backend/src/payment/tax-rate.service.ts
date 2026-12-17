import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { ClockService } from '../common/clock.service.js';
import { PrismaService } from '../common/prisma.service.js';
import type { EffectiveRate } from './billing-calculator.js';
import { TaxRateRepository, type TaxRateRow } from './tax-rate.repository.js';
import {
  localDate,
  planNewRate,
  TaxScheduleError,
  type IsoDate,
} from './tax-schedule.js';

export interface NewTaxRateInput {
  taxGroupId: number;
  rate: number;
  validFrom: IsoDate;
  validTo: IsoDate | null;
  reason: string;
}

export interface TaxGroupSchedule {
  taxGroupId: number;
  currentRate: number | null; // mức đang áp dụng hôm nay
  rates: Omit<TaxRateRow, 'taxGroupId'>[];
}

// UC-H01: thuế suất theo nhóm món có ngày hiệu lực (P13, BR-H02, BR-H13).
@Injectable()
export class TaxRateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: TaxRateRepository,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  /** Bước 1: từng nhóm thuế với các thuế suất và mức đang áp dụng hôm nay. Tên nhóm lấy ở catalog. */
  async list(): Promise<TaxGroupSchedule[]> {
    const today = localDate(this.clock.now());
    const groups = new Map<number, TaxGroupSchedule>();
    for (const { taxGroupId, ...r } of await this.rates.listAll()) {
      const g = groups.get(taxGroupId) ?? {
        taxGroupId,
        currentRate: null,
        rates: [],
      };
      g.rates.push(r);
      if (r.validFrom <= today && (r.validTo == null || r.validTo >= today))
        g.currentRate = r.rate;
      groups.set(taxGroupId, g);
    }
    return [...groups.values()];
  }

  /** Bước 2–7: thêm thuế suất; mức bị thay và mức nối tiếp lưu trong cùng một giao dịch. */
  async add(
    user: AuthUser,
    input: NewTaxRateInput,
    device?: string,
  ): Promise<TaxGroupSchedule> {
    const today = localDate(this.clock.now());
    try {
      // Serializable: hai quản ca cùng thêm cho một nhóm thì một người bị 409, bảng không bị chồng.
      await this.prisma.$transaction(
        async (tx) => {
          const existing = await this.rates.findByGroup(input.taxGroupId, tx);
          // A3 (thêm nhóm thuế) cần module catalog, chưa cài: nhóm phải đã có ít nhất một mức.
          if (!existing.length)
            throw new NotFoundException(
              'Nhóm thuế không tồn tại hoặc chưa có thuế suất',
            );
          const plan = planNewRate(
            existing,
            {
              rate: input.rate,
              validFrom: input.validFrom,
              validTo: input.validTo,
            },
            today,
          );
          const created = await this.rates.applyPlan(
            input.taxGroupId,
            plan,
            tx,
          );
          // Bước 7, BR-G05, BR-H13: nhật ký "đổi tham số" P13 ghi cùng giao dịch: trước/sau từng mức thay đổi và lý do.
          const t = plan.truncate;
          await this.audit.record(
            {
              action: 'PARAM_CHANGED',
              actorId: user.id,
              device,
              target: `P13:tax_group:${input.taxGroupId}`,
              before: t ? { truncated: { id: t.id, validTo: t.oldValidTo } } : {},
              after: {
                truncated: t ? { id: t.id, validTo: t.newValidTo } : null,
                created: created.map(({ id, rate, validFrom, validTo }) => ({ id, rate, validFrom, validTo })),
              },
              reason: input.reason,
            },
            tx,
          );
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (e) {
      if (e instanceof TaxScheduleError)
        throw new BadRequestException({ message: e.message, field: e.field }); // A1
      if ((e as { code?: string }).code === 'P2034')
        throw new ConflictException(
          'Thuế suất của nhóm vừa được người khác thay đổi, tải lại rồi thử lại',
        );
      throw e;
    }

    return (await this.list()).find((g) => g.taxGroupId === input.taxGroupId)!;
  }

  /** Thuế suất cho BillingCalculator.taxByGroup, theo thời điểm hóa đơn sang Đã thanh toán (BR-H02). */
  async effectiveRates(
    taxGroupIds: number[],
    at: Date,
    tx?: Parameters<TaxRateRepository['findEffective']>[2],
  ): Promise<EffectiveRate[]> {
    const rows = await this.rates.findEffective(taxGroupIds, localDate(at), tx);
    return rows.map((r) => ({ taxGroupId: r.taxGroupId, rate: r.rate }));
  }
}
