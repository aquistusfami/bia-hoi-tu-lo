import {
  BillingCalculator,
  BillingError,
  type BillableLine,
  type BilledLine,
  type SaleUnitInfo,
} from './billing-calculator.js';

// Ca kiểm thử lấy từ docs/dac-ta/nhom-eh.md mục 2.2 (V1–V8). V6 (chia đều, BR-E07) thuộc UC-E03, tầng Nên có.

const FOOD = 1; // nhóm thuế đồ ăn
const BEER = 2; // nhóm thuế bia, rượu
const calc = new BillingCalculator();

const units: SaleUnitInfo[] = [
  { id: 10, taxGroupId: FOOD, bottlesPerUnit: null, refundPerBottle: null }, // đĩa
  { id: 20, taxGroupId: BEER, bottlesPerUnit: null, refundPerBottle: null }, // chai lẻ
  { id: 21, taxGroupId: BEER, bottlesPerUnit: 20, refundPerBottle: 14_000 }, // két 20 chai bán giá riêng
];

function line(
  id: number,
  saleUnitId: number,
  unitPrice: number,
  qtyServed: number,
  extra: Partial<BillableLine> = {},
): BillableLine {
  return {
    orderLineId: id,
    saleUnitId,
    unitPrice,
    qtyServed,
    qtyReturned: 0,
    qtyWaived: 0,
    bottlesReturned: 0,
    ...extra,
  };
}

// Hóa đơn V1: đồ ăn 600.000đ, bia 400.000đ.
const v1: BilledLine[] = [
  { orderLineId: 1, quantity: 4, amount: 600_000, taxGroupId: FOOD },
  { orderLineId: 2, quantity: 20, amount: 400_000, taxGroupId: BEER },
];
const before2027 = [
  { taxGroupId: FOOD, rate: '8.00' },
  { taxGroupId: BEER, rate: '10.00' },
];
const from2027 = [
  { taxGroupId: FOOD, rate: '10.00' },
  { taxGroupId: BEER, rate: '10.00' },
];

describe('BillingCalculator', () => {
  describe('thành tiền dòng (BR-E03, BR-E04)', () => {
    it('V4 – trả chai theo giá lẻ: 40 chai, trả 5 → 35 × 15.000 = 525.000', () => {
      const [b] = calc.billLines(
        [line(1, 20, 15_000, 40, { qtyReturned: 5 })],
        units,
      );
      expect(b).toEqual({
        orderLineId: 1,
        quantity: 35,
        amount: 525_000,
        taxGroupId: BEER,
      });
    });

    it('V5 – két giá riêng: 2 két × 300.000 − 5 chai × 14.000 = 530.000 (không trừ theo giá lẻ)', () => {
      const [b] = calc.billLines(
        [line(1, 21, 300_000, 2, { bottlesReturned: 5 })],
        units,
      );
      expect(b).toEqual({
        orderLineId: 1,
        quantity: 2,
        amount: 530_000,
        taxGroupId: BEER,
      });
    });

    it('trừ số được miễn, không âm', () => {
      const [a, b] = calc.billLines(
        [
          line(1, 10, 150_000, 3, { qtyWaived: 1 }),
          line(2, 20, 15_000, 2, { qtyReturned: 2, qtyWaived: 1 }),
        ],
        units,
      );
      expect(a.amount).toBe(300_000);
      expect(b).toMatchObject({ quantity: 0, amount: 0 });
    });

    it('két: số chai trả không vượt số chai đã tính tiền', () => {
      expect(() =>
        calc.billLines(
          [line(1, 21, 300_000, 1, { bottlesReturned: 21 })],
          units,
        ),
      ).toThrow(BillingError);
    });

    it('dòng không phải két không được ghi số chai trả', () => {
      expect(() =>
        calc.billLines([line(1, 20, 15_000, 5, { bottlesReturned: 1 })], units),
      ).toThrow(BillingError);
    });

    it('thiếu đơn vị bán hoặc số lượng âm thì báo lỗi', () => {
      expect(() => calc.billLines([line(1, 99, 1_000, 1)], units)).toThrow(
        BillingError,
      );
      expect(() => calc.billLines([line(1, 10, 1_000, -1)], units)).toThrow(
        BillingError,
      );
    });
  });

  describe('số phải trả (BR-E06)', () => {
    it('trừ giảm giá, không âm', () => {
      expect(calc.amountDue(v1, 0)).toBe(1_000_000);
      expect(calc.amountDue(v1, 50_000)).toBe(950_000);
      expect(calc.amountDue([], 0)).toBe(0);
    });
  });

  describe('thuế khấu trừ (BR-H02, BR-H03)', () => {
    it('V1 – trước 01/01/2027: đồ ăn 8%, bia 10%', () => {
      const taxes = calc.taxByGroup(v1, 0, before2027);
      expect(taxes).toEqual([
        {
          taxGroupId: FOOD,
          rate: 8,
          taxableAmount: 600_000,
          taxAmount: 44_444,
          netAmount: 555_556,
        },
        {
          taxGroupId: BEER,
          rate: 10,
          taxableAmount: 400_000,
          taxAmount: 36_364,
          netAmount: 363_636,
        },
      ]);
      expect(taxes.reduce((s, t) => s + t.taxAmount, 0)).toBe(80_808);
      expect(taxes.reduce((s, t) => s + t.netAmount, 0)).toBe(919_192);
    });

    it('V2 – từ 01/01/2027: đồ ăn 10%, khách vẫn trả 1.000.000', () => {
      const [food, beer] = calc.taxByGroup(v1, 0, from2027);
      expect(food).toMatchObject({ taxAmount: 54_545, netAmount: 545_455 });
      expect(beer).toMatchObject({ taxAmount: 36_364 });
      expect(calc.amountDue(v1, 0)).toBe(1_000_000);
    });

    it('nhóm chưa có thuế suất hiệu lực thì báo lỗi', () => {
      expect(() =>
        calc.taxByGroup(v1, 0, [{ taxGroupId: FOOD, rate: 8 }]),
      ).toThrow(BillingError);
    });
  });

  describe('giảm giá phân bổ (BR-H05)', () => {
    it('V3 – giảm 50.000: đồ ăn 30.000, bia 20.000; thuế 42.222 và 34.545', () => {
      expect(calc.allocateDiscount(v1, 50_000)).toEqual([30_000, 20_000]);
      const [food, beer] = calc.taxByGroup(v1, 50_000, before2027);
      expect(food).toMatchObject({ taxableAmount: 570_000, taxAmount: 42_222 });
      expect(beer).toMatchObject({ taxableAmount: 380_000, taxAmount: 34_545 });
    });

    it('phần lệch làm tròn dồn vào dòng có thành tiền lớn nhất', () => {
      const billed = [33_333, 33_333, 33_334].map((amount, i) => ({
        orderLineId: i + 1,
        quantity: 1,
        amount,
        taxGroupId: FOOD,
      }));
      expect(calc.allocateDiscount(billed, 10_000)).toEqual([
        3_333, 3_333, 3_334,
      ]);
    });

    it('thành tiền bằng nhau thì dồn vào dòng gọi trước', () => {
      const billed = [1, 2, 3].map((id) => ({
        orderLineId: id,
        quantity: 1,
        amount: 1,
        taxGroupId: FOOD,
      }));
      const shares = calc.allocateDiscount(billed, 2);
      expect(shares).toEqual([0, 1, 1]);
    });

    it('giảm giá vượt tổng tiền hàng thì báo lỗi', () => {
      expect(() => calc.allocateDiscount(v1, 1_000_001)).toThrow(BillingError);
    });
  });

  describe('thuế hóa đơn chia đều / theo số tiền (BR-E07, BR-H06)', () => {
    it('V6 – chia đều 1.000.000 cho 3: hóa đơn 334.000 thuế theo tỷ lệ 6:4', () => {
      const [food, beer] = calc.taxByAssigned(v1, 334_000, 0, before2027);
      expect(food).toMatchObject({ taxableAmount: 200_400, taxAmount: 14_844 });
      expect(beer).toMatchObject({ taxableAmount: 133_600, taxAmount: 12_145 });
      expect(food.taxableAmount + beer.taxableAmount).toBe(334_000);
    });

    it('giảm giá trừ vào số phải trả đã chốt rồi mới phân bổ thuế (BR-H03)', () => {
      const taxes = calc.taxByAssigned(v1, 334_000, 34_000, before2027);
      expect(taxes.reduce((s, t) => s + t.taxableAmount, 0)).toBe(300_000);
      expect(taxes.map((t) => t.taxableAmount)).toEqual([180_000, 120_000]);
    });

    it('lệch làm tròn dồn vào nhóm thành tiền lớn nhất, bằng nhau thì nhóm trước (BR-H05)', () => {
      const three = [
        { orderLineId: 1, quantity: 1, amount: 1, taxGroupId: FOOD },
        { orderLineId: 2, quantity: 1, amount: 1, taxGroupId: BEER },
        { orderLineId: 3, quantity: 1, amount: 1, taxGroupId: 3 },
      ];
      const rates = [
        ...before2027,
        { taxGroupId: 3, rate: '10.00' },
      ];
      const taxes = calc.taxByAssigned(three, 100, 0, rates);
      expect(taxes.map((t) => t.taxableAmount)).toEqual([34, 33, 33]);
    });

    it('nhóm chưa có thuế suất hiệu lực thì báo lỗi', () => {
      expect(() =>
        calc.taxByAssigned(v1, 334_000, 0, [{ taxGroupId: FOOD, rate: 8 }]),
      ).toThrow(BillingError);
    });
  });

  describe('phân bổ giao dịch và trạng thái hóa đơn (BR-E08, BR-E09)', () => {
    it('V7 – hỗn hợp: tiền mặt 400.000 rồi chuyển khoản 550.000', () => {
      const due = 950_000;
      const cash = calc.allocate(400_000, due);
      expect(cash).toEqual({ allocated: 400_000, excess: 0 });
      expect(calc.statusFor(400_000, due)).toBe('PARTIALLY_PAID');
      // chuyển khoản Chờ xác nhận chưa tính vào đã thu
      const transfer = calc.allocate(550_000, due - cash.allocated);
      expect(transfer).toEqual({ allocated: 550_000, excess: 0 });
      expect(calc.statusFor(cash.allocated + transfer.allocated, due)).toBe(
        'PAID',
      );
    });

    it('V8 – chuyển khoản dư: nhận 120.000 cho hóa đơn 100.000 → phân bổ 100.000, dư 20.000', () => {
      expect(calc.allocate(120_000, 100_000)).toEqual({
        allocated: 100_000,
        excess: 20_000,
      });
      expect(calc.statusFor(100_000, 100_000)).toBe('PAID');
    });

    it('V7 biến thể – tiền mặt 1.000.000 cho hóa đơn 950.000: ghi 950.000, thối 50.000', () => {
      expect(calc.allocate(1_000_000, 950_000)).toEqual({
        allocated: 950_000,
        excess: 50_000,
      });
    });

    it('chưa có giao dịch thành công thì Mở', () => {
      expect(calc.statusFor(0, 950_000)).toBe('OPEN');
    });
  });
});
