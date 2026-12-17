import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../common/prisma.service.js';
import type {
  IsoDate,
  ScheduledRate,
  TaxSchedulePlan,
} from './tax-schedule.js';

// Bảng tax_rate thuộc module payment (docs/05-co-so-du-lieu.md). tax_group thuộc catalog: không đọc ở đây.
// Khi #64 merge, đổi Tx sang DbTx của common/prisma.service.
type Tx = Prisma.TransactionClient;

export interface TaxRateRow extends ScheduledRate {
  taxGroupId: number;
}

const toDate = (d: IsoDate) => new Date(`${d}T00:00:00.000Z`); // cột @db.Date
const toIso = (d: Date) => d.toISOString().slice(0, 10);

function toRow(r: {
  id: number;
  taxGroupId: number;
  rate: { toString(): string };
  validFrom: Date;
  validTo: Date | null;
}): TaxRateRow {
  return {
    id: r.id,
    taxGroupId: r.taxGroupId,
    rate: Number(r.rate.toString()),
    validFrom: toIso(r.validFrom),
    validTo: r.validTo ? toIso(r.validTo) : null,
  };
}

@Injectable()
export class TaxRateRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listAll(): Promise<TaxRateRow[]> {
    const rows = await this.prisma.taxRate.findMany({
      orderBy: [{ taxGroupId: 'asc' }, { validFrom: 'asc' }],
    });
    return rows.map(toRow);
  }

  async findByGroup(
    taxGroupId: number,
    tx: Tx = this.prisma,
  ): Promise<TaxRateRow[]> {
    const rows = await tx.taxRate.findMany({
      where: { taxGroupId },
      orderBy: { validFrom: 'asc' },
    });
    return rows.map(toRow);
  }

  /** Thuế suất hiệu lực tại ngày day của các nhóm (BR-H02). Nhóm không có mức nào thì không có trong kết quả. */
  async findEffective(
    taxGroupIds: number[],
    day: IsoDate,
    tx: Tx = this.prisma,
  ): Promise<TaxRateRow[]> {
    const d = toDate(day);
    const rows = await tx.taxRate.findMany({
      where: {
        taxGroupId: { in: taxGroupIds },
        validFrom: { lte: d },
        OR: [{ validTo: null }, { validTo: { gte: d } }],
      },
    });
    return rows.map(toRow);
  }

  async removeFuture(current: TaxRateRow, previous: TaxRateRow, tx: Tx) {
    await tx.taxRate.delete({ where: { id: current.id } });
    await tx.taxRate.update({
      where: { id: previous.id },
      data: { validTo: current.validTo ? toDate(current.validTo) : null },
    });
  }

  /** UC-H01 bước 6: lưu bảng dự kiến (chỉ gọi trong giao dịch). */
  async applyPlan(
    taxGroupId: number,
    plan: TaxSchedulePlan,
    tx: Tx,
  ): Promise<TaxRateRow[]> {
    if (plan.truncate) {
      await tx.taxRate.update({
        where: { id: plan.truncate.id },
        data: { validTo: toDate(plan.truncate.newValidTo) },
      });
    }
    const created: TaxRateRow[] = [];
    for (const r of plan.create) {
      const row = await tx.taxRate.create({
        data: {
          taxGroupId,
          rate: r.rate.toFixed(2),
          validFrom: toDate(r.validFrom),
          validTo: r.validTo ? toDate(r.validTo) : null,
        },
      });
      created.push(toRow(row));
    }
    return created;
  }
}
