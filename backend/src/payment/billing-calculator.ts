import { Injectable } from '@nestjs/common';

// Công thức tính tiền và thuế (docs/dac-ta/nhom-eh.md mục 2; docs/02 BR-E03…E09, BR-H03, BR-H05).
// Hàm thuần: không đọc CSDL, không lấy giờ hệ thống; mọi số tiền là số nguyên đồng.
// Kiểm thử theo các ví dụ V1–V8 ở billing-calculator.spec.ts (NFR06).

/** Dòng món của phiên, do SessionService.getForBilling trả về. Thứ tự mảng = thứ tự gọi món. */
export interface BillableLine {
  orderLineId: number;
  saleUnitId: number;
  unitPrice: number; // giá chốt lúc gọi (BR-B02)
  qtyServed: number;
  qtyReturned: number; // theo đơn vị bán
  qtyWaived: number;
  bottlesReturned: number; // chỉ dòng két (BR-E04)
}

/** Thông tin đơn vị bán từ CatalogService.getSaleUnits. */
export interface SaleUnitInfo {
  id: number;
  name?: string; // tên hiển thị trên tạm tính, hóa đơn (mục 6.2); không dùng để tính
  taxGroupId: number;
  bottlesPerUnit: number | null; // két: số chai
  refundPerBottle: number | null; // két bán giá riêng: giá hoàn mỗi chai
}

export interface BilledLine {
  orderLineId: number;
  quantity: number; // số lượng tính tiền
  amount: number; // thành tiền dòng, trước giảm giá
  taxGroupId: number;
}

/** Thuế suất đang hiệu lực của một nhóm; rate là phần trăm (8, '8.00', Prisma Decimal…). */
export interface EffectiveRate {
  taxGroupId: number;
  rate: number | string | { toString(): string };
}

export interface TaxLine {
  taxGroupId: number;
  rate: number; // phần trăm
  taxableAmount: number; // thành tiền sau giảm giá, đã gồm thuế
  taxAmount: number;
  netAmount: number; // giá chưa thuế
}

export interface Allocation {
  allocated: number; // phần trả vào hóa đơn
  excess: number; // phần dư
}

export type InvoiceStatus = 'OPEN' | 'PARTIALLY_PAID' | 'PAID';

export class BillingError extends Error {}

@Injectable()
export class BillingCalculator {
  /** Bước 1: số lượng tính tiền và thành tiền từng dòng (BR-E03, BR-E04). Dòng có thành tiền 0 vẫn trả về. */
  billLines(lines: BillableLine[], units: SaleUnitInfo[]): BilledLine[] {
    const unitById = new Map(units.map((u) => [u.id, u]));
    return lines.map((line) => {
      const unit = unitById.get(line.saleUnitId);
      if (!unit)
        throw new BillingError(
          `Thiếu đơn vị bán ${line.saleUnitId} của dòng ${line.orderLineId}`,
        );
      for (const k of [
        'unitPrice',
        'qtyServed',
        'qtyReturned',
        'qtyWaived',
        'bottlesReturned',
      ] as const) {
        if (!Number.isInteger(line[k]) || line[k] < 0)
          throw new BillingError(`Dòng ${line.orderLineId}: ${k} không hợp lệ`);
      }

      if (unit.refundPerBottle != null) {
        // BR-E04: két bán giá riêng, số chai trả trừ theo giá hoàn mỗi chai, không theo giá lẻ.
        const quantity = Math.max(0, line.qtyServed - line.qtyWaived);
        const maxBottles = quantity * (unit.bottlesPerUnit ?? 0);
        if (line.bottlesReturned > maxBottles) {
          throw new BillingError(
            `Dòng ${line.orderLineId}: trả ${line.bottlesReturned} chai, vượt ${maxBottles} chai đã tính tiền`,
          );
        }
        const amount = Math.max(
          0,
          quantity * line.unitPrice -
            line.bottlesReturned * unit.refundPerBottle,
        );
        return {
          orderLineId: line.orderLineId,
          quantity,
          amount,
          taxGroupId: unit.taxGroupId,
        };
      }

      if (line.bottlesReturned > 0) {
        throw new BillingError(
          `Dòng ${line.orderLineId}: chỉ dòng két mới ghi số chai trả (BR-E04)`,
        );
      }
      // BR-E03: số đã phục vụ − số đã trả − số được miễn, không âm.
      const quantity = Math.max(
        0,
        line.qtyServed - line.qtyReturned - line.qtyWaived,
      );
      return {
        orderLineId: line.orderLineId,
        quantity,
        amount: quantity * line.unitPrice,
        taxGroupId: unit.taxGroupId,
      };
    });
  }

  /** Bước 3: tổng tiền hàng. Phụ thu (BR-H12) chưa cài vì P18 = 0%. */
  subtotal(billed: BilledLine[]): number {
    return billed.reduce((s, l) => s + l.amount, 0);
  }

  /** Bước 5: số phải trả = tổng tiền hàng − giảm giá, không âm (BR-E06). Cọc (BR-E10) thuộc tầng Mở rộng, bằng 0. */
  amountDue(billed: BilledLine[], discount: number): number {
    assertMoney(discount, 'Giảm giá');
    return Math.max(0, this.subtotal(billed) - discount);
  }

  /**
   * Bước 4: phân bổ giảm giá vào từng dòng theo tỷ lệ thành tiền, làm tròn đến đồng;
   * phần lệch do làm tròn dồn vào dòng có thành tiền lớn nhất, bằng nhau thì dòng gọi trước (BR-H05).
   * Trả về giảm giá của từng dòng, cùng thứ tự với billed.
   */
  allocateDiscount(billed: BilledLine[], discount: number): number[] {
    assertMoney(discount, 'Giảm giá');
    const total = this.subtotal(billed);
    if (discount > total)
      throw new BillingError(
        `Giảm giá ${discount} vượt tổng tiền hàng ${total}`,
      );
    if (discount === 0) return billed.map(() => 0);

    const shares = billed.map((l) => roundDiv(discount * l.amount, total));
    let largest = 0;
    billed.forEach((l, i) => {
      if (l.amount > billed[largest].amount) largest = i;
    });
    shares[largest] += discount - shares.reduce((s, x) => s + x, 0);
    return shares;
  }

  /**
   * Bước 6: thuế từng nhóm theo phương pháp khấu trừ, giá đã gồm thuế (BR-H03):
   * tiền thuế = thành tiền sau giảm × t/(1+t), làm tròn đến đồng; giá chưa thuế = thành tiền − tiền thuế.
   * rates là thuế suất hiệu lực lúc hóa đơn sang Đã thanh toán (BR-H02), do TaxRateRepository chọn.
   */
  taxByGroup(
    billed: BilledLine[],
    discount: number,
    rates: EffectiveRate[],
  ): TaxLine[] {
    const shares = this.allocateDiscount(billed, discount);
    const taxable = new Map<number, number>();
    billed.forEach((l, i) =>
      taxable.set(
        l.taxGroupId,
        (taxable.get(l.taxGroupId) ?? 0) + l.amount - shares[i],
      ),
    );

    const bp = new Map(rates.map((r) => [r.taxGroupId, toBasisPoints(r.rate)]));
    return [...taxable.entries()]
      .sort(([a], [b]) => a - b)
      .map(([taxGroupId, taxableAmount]) => {
        const rateBp = bp.get(taxGroupId);
        if (rateBp == null)
          throw new BillingError(
            `Nhóm thuế ${taxGroupId} chưa có thuế suất hiệu lực`,
          );
        // t/(1+t) với t = rateBp/10000 → rateBp / (10000 + rateBp)
        const taxAmount = roundDiv(taxableAmount * rateBp, 10000 + rateBp);
        return {
          taxGroupId,
          rate: rateBp / 100,
          taxableAmount,
          taxAmount,
          netAmount: taxableAmount - taxAmount,
        };
      });
  }

  /**
   * Bước 6 cho hóa đơn chia đều / theo số tiền (BR-H06): hóa đơn không có dòng riêng, chỉ có số phải trả đã chốt
   * (`assigned`). Thuế phân bổ số phải trả sau giảm theo tỷ lệ thành tiền các nhóm thuế của phần tách; lệch do làm
   * tròn dồn vào nhóm thành tiền lớn nhất, bằng nhau thì nhóm xuất hiện trước (như BR-H05).
   */
  taxByAssigned(
    billed: BilledLine[],
    assigned: number,
    discount: number,
    rates: EffectiveRate[],
  ): TaxLine[] {
    assertMoney(assigned, 'Số phải trả');
    assertMoney(discount, 'Giảm giá');
    const gross = new Map<number, number>();
    for (const l of billed)
      gross.set(l.taxGroupId, (gross.get(l.taxGroupId) ?? 0) + l.amount);
    const total = this.subtotal(billed);
    if (total <= 0)
      throw new BillingError('Phần tách không còn thành tiền để phân bổ thuế (BR-H06)');
    const taxable = Math.max(0, assigned - discount);
    const shares = new Map<number, number>();
    for (const [g, amount] of gross) shares.set(g, roundDiv(taxable * amount, total));
    let largest = [...gross.keys()][0];
    for (const [g, amount] of gross) if (amount > gross.get(largest)!) largest = g;
    const diff = taxable - [...shares.values()].reduce((s, x) => s + x, 0);
    shares.set(largest, shares.get(largest)! + diff);

    const bp = new Map(rates.map((r) => [r.taxGroupId, toBasisPoints(r.rate)]));
    return [...shares.entries()]
      .sort(([a], [b]) => a - b)
      .map(([taxGroupId, taxableAmount]) => {
        const rateBp = bp.get(taxGroupId);
        if (rateBp == null)
          throw new BillingError(
            `Nhóm thuế ${taxGroupId} chưa có thuế suất hiệu lực`,
          );
        const taxAmount = roundDiv(taxableAmount * rateBp, 10000 + rateBp);
        return {
          taxGroupId,
          rate: rateBp / 100,
          taxableAmount,
          taxAmount,
          netAmount: taxableAmount - taxAmount,
        };
      });
  }

  /** Tách số thực nhận thành phần phân bổ (không vượt còn phải trả) và phần dư (BR-E09). */
  allocate(received: number, remaining: number): Allocation {
    assertMoney(received, 'Số tiền nhận');
    assertMoney(remaining, 'Còn phải trả');
    const allocated = Math.min(received, remaining);
    return { allocated, excess: received - allocated };
  }

  /** Trạng thái hóa đơn theo tổng phần phân bổ của các giao dịch thành công (BR-E08, BR-E09). */
  statusFor(allocatedTotal: number, amountDue: number): InvoiceStatus {
    if (allocatedTotal >= amountDue) return 'PAID';
    return allocatedTotal > 0 ? 'PARTIALLY_PAID' : 'OPEN';
  }
}

function assertMoney(v: number, name: string): void {
  if (!Number.isInteger(v) || v < 0)
    throw new BillingError(`${name} phải là số nguyên đồng không âm`);
}

/** Chia số nguyên, làm tròn nửa lên (số không âm). */
function roundDiv(num: number, den: number): number {
  return Math.floor((2 * num + den) / (2 * den));
}

/** '8.00' | 8 | Decimal → 800 (phần trăm × 100). */
function toBasisPoints(rate: EffectiveRate['rate']): number {
  const n = Number(typeof rate === 'number' ? rate : rate.toString());
  if (!Number.isFinite(n) || n < 0)
    throw new BillingError(`Thuế suất không hợp lệ: ${String(rate)}`);
  return Math.round(n * 100);
}
