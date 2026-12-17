import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { ClockService } from '../common/clock.service.js';
import { PrismaService } from '../common/prisma.service.js';
import type { EffectiveRate } from './billing-calculator.js';
import { TaxRateRepository, type TaxRateRow } from './tax-rate.repository.js';
import {
  localDate,
  type NewRate,
  addDays,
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
    private readonly catalog: CatalogService,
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

  // A3: nhóm mới chưa có hóa đơn. Mức đầu tiên có hiệu lực ngay khi tạo nhóm.
  async createGroup(user: AuthUser, input: { name: string; forAlcohol: boolean; rate: number; reason: string }, device?: string) {
    const today = localDate(this.clock.now());
    try {
      return await this.prisma.$transaction(async (tx) => {
        const plan = planNewRate([], { rate: input.rate, validFrom: today, validTo: null }, addDays(today, -1));
        const group = await this.catalog.createTaxGroup(input.name, input.forAlcohol, tx);
        await this.rates.applyPlan(group.id, plan, tx);
        await this.audit.record({
          action: 'PARAM_CHANGED', actorId: user.id, device, target: `P13:tax_group:${group.id}`,
          after: { ...group, rate: input.rate, validFrom: today }, reason: input.reason,
        }, tx);
        return group;
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('Tên nhóm thuế đã tồn tại');
      if (e instanceof TaxScheduleError) throw new BadRequestException(e.message);
      throw e;
    }
  }

  // A2: nối lại mức ngay trước khoảng bị gỡ, sau đó kiểm tra lịch thay thế như khi thêm.
  async revise(user: AuthUser, input: { taxGroupId: number; id: number; replacement: NewRate | null; reason: string }, device?: string) {
    const { taxGroupId, id, replacement } = input;
    const today = localDate(this.clock.now());
    try {
      return await this.prisma.$transaction(async (tx) => {
        const rows = await this.rates.findByGroup(taxGroupId, tx);
        const index = rows.findIndex((r) => r.id === id);
        if (index < 0) throw new ConflictException('Lịch đã thay đổi. Vui lòng tải lại.');
        const current = rows[index];
        const previous = rows[index - 1];
        if (current.validFrom <= today || !previous)
          throw new BadRequestException('Chỉ được thay đổi mức chưa có hiệu lực sau mức đầu tiên');
        await this.rates.removeFuture(current, previous, tx);
        if (replacement) {
          const rest = await this.rates.findByGroup(taxGroupId, tx);
          await this.rates.applyPlan(taxGroupId, planNewRate(rest, replacement, today), tx);
        }
        const updated = await this.rates.findByGroup(taxGroupId, tx);
        await this.audit.record({
          action: 'PARAM_CHANGED', actorId: user.id, device, target: `P13:tax_group:${taxGroupId}`,
          before: rows.map((r) => ({ ...r })), after: updated.map((r) => ({ ...r })), reason: input.reason,
        }, tx);
        return updated;
      }, { isolationLevel: 'Serializable' });
    } catch (e) {
      if (e instanceof TaxScheduleError) throw new BadRequestException(e.message);
      if (['P2034', 'P2025'].includes((e as { code?: string }).code ?? ''))
        throw new ConflictException('Lịch đã thay đổi. Vui lòng tải lại.');
      throw e;
    }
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
          // Nhóm đã có mức đầu tiên khi được tạo.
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
