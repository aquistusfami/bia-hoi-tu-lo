import {
  addDays,
  localDate,
  planNewRate,
  TaxScheduleError,
  type ScheduledRate,
} from './tax-schedule.js';

// UC-H01 luồng chính và A1 (docs/dac-ta/nhom-eh.md); ví dụ lấy đúng như đặc tả.

const today = '2026-12-08';

describe('planNewRate (UC-H01, BR-H13)', () => {
  it('ví dụ 1 – mức mới không có ngày kết thúc: 8% từ 01/07/2025 kết thúc 31/12/2026, thêm 10% từ 01/01/2027', () => {
    const food: ScheduledRate[] = [
      { id: 1, rate: 8, validFrom: '2025-07-01', validTo: null },
    ];
    expect(
      planNewRate(
        food,
        { rate: 10, validFrom: '2027-01-01', validTo: null },
        today,
      ),
    ).toEqual({
      truncate: { id: 1, oldValidTo: null, newValidTo: '2026-12-31' },
      create: [{ rate: 10, validFrom: '2027-01-01', validTo: null }],
    });
  });

  it('ví dụ 2 – mức mới có ngày kết thúc: thêm mức nối tiếp cùng thuế suất cũ', () => {
    const group: ScheduledRate[] = [
      { id: 1, rate: 8, validFrom: '2025-07-01', validTo: '2026-12-31' },
      { id: 2, rate: 10, validFrom: '2027-01-01', validTo: null },
    ];
    expect(
      planNewRate(
        group,
        { rate: 8, validFrom: '2027-02-01', validTo: '2027-06-30' },
        today,
      ),
    ).toEqual({
      truncate: { id: 2, oldValidTo: null, newValidTo: '2027-01-31' },
      create: [
        { rate: 8, validFrom: '2027-02-01', validTo: '2027-06-30' },
        { rate: 10, validFrom: '2027-07-01', validTo: null },
      ],
    });
  });

  it('mức bị thay có ngày kết thúc sau mức mới: mức nối tiếp giữ ngày kết thúc cũ', () => {
    const group: ScheduledRate[] = [
      { id: 1, rate: 8, validFrom: '2025-07-01', validTo: '2026-12-31' },
      { id: 2, rate: 10, validFrom: '2027-01-01', validTo: null },
    ];
    const plan = planNewRate(
      group,
      { rate: 5, validFrom: '2026-12-20', validTo: '2026-12-25' },
      today,
    );
    expect(plan.truncate).toEqual({
      id: 1,
      oldValidTo: '2026-12-31',
      newValidTo: '2026-12-19',
    });
    expect(plan.create[1]).toEqual({
      rate: 8,
      validFrom: '2026-12-26',
      validTo: '2026-12-31',
    });
  });

  describe('A1 – dữ liệu không hợp lệ', () => {
    const food: ScheduledRate[] = [
      { id: 1, rate: 8, validFrom: '2025-07-01', validTo: null },
    ];
    const field = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        if (e instanceof TaxScheduleError) return e.field;
        throw e;
      }
      return 'không lỗi';
    };

    it('mức ngoài 0–100% hoặc quá 2 chữ số thập phân', () => {
      expect(
        field(() =>
          planNewRate(
            food,
            { rate: 101, validFrom: '2027-01-01', validTo: null },
            today,
          ),
        ),
      ).toBe('rate');
      expect(
        field(() =>
          planNewRate(
            food,
            { rate: -1, validFrom: '2027-01-01', validTo: null },
            today,
          ),
        ),
      ).toBe('rate');
      expect(
        field(() =>
          planNewRate(
            food,
            { rate: 8.125, validFrom: '2027-01-01', validTo: null },
            today,
          ),
        ),
      ).toBe('rate');
    });

    it('ngày bắt đầu trong quá khứ hoặc không phải ngày thật', () => {
      expect(
        field(() =>
          planNewRate(
            food,
            { rate: 10, validFrom: '2026-12-07', validTo: null },
            today,
          ),
        ),
      ).toBe('validFrom');
      expect(
        field(() =>
          planNewRate(
            food,
            { rate: 10, validFrom: '2027-02-30', validTo: null },
            today,
          ),
        ),
      ).toBe('validFrom');
    });

    it('ngày bắt đầu là hôm nay thì báo lỗi, vì sẽ áp ngược vào hóa đơn đã thanh toán trong ngày (BR-H13)', () => {
      expect(() =>
        planNewRate(food, { rate: 10, validFrom: today, validTo: null }, today),
      ).toThrow('Ngày bắt đầu phải từ ngày mai');
    });

    it('ngày bắt đầu từ ngày mai thì được', () => {
      expect(
        planNewRate(
          food,
          { rate: 10, validFrom: '2026-12-09', validTo: null },
          today,
        ).truncate?.newValidTo,
      ).toBe('2026-12-08');
    });

    it('ngày kết thúc sớm hơn ngày bắt đầu', () => {
      expect(
        field(() =>
          planNewRate(
            food,
            { rate: 10, validFrom: '2027-01-02', validTo: '2027-01-01' },
            today,
          ),
        ),
      ).toBe('validTo');
    });

    it('chồng lên mức đã lên lịch trong tương lai', () => {
      const group: ScheduledRate[] = [
        { id: 1, rate: 8, validFrom: '2025-07-01', validTo: '2026-12-31' },
        { id: 2, rate: 10, validFrom: '2027-01-01', validTo: null },
      ];
      // bắt đầu trùng ngày mức đã lên lịch
      expect(
        field(() =>
          planNewRate(
            group,
            { rate: 9, validFrom: '2027-01-01', validTo: null },
            today,
          ),
        ),
      ).toBe('validFrom');
      // mức mới không ngày kết thúc chồng lên mức từ 01/01/2027
      expect(
        field(() =>
          planNewRate(
            group,
            { rate: 9, validFrom: '2026-12-20', validTo: null },
            today,
          ),
        ),
      ).toBe('validFrom');
    });

    it('nhóm không còn thuế suất sau ngày kết thúc của mức mới', () => {
      const ended: ScheduledRate[] = [
        { id: 1, rate: 8, validFrom: '2025-07-01', validTo: '2026-12-31' },
      ];
      expect(
        field(() =>
          planNewRate(
            ended,
            { rate: 10, validFrom: '2026-12-20', validTo: '2026-12-25' },
            today,
          ),
        ),
      ).toBe('validTo');
    });

    it('nhóm bị hở thuế suất', () => {
      const ended: ScheduledRate[] = [
        { id: 1, rate: 8, validFrom: '2025-07-01', validTo: '2026-12-31' },
      ];
      expect(
        field(() =>
          planNewRate(
            ended,
            { rate: 10, validFrom: '2027-01-05', validTo: null },
            today,
          ),
        ),
      ).toBe('validFrom');
    });
  });
});

describe('ngày', () => {
  it('addDays qua tháng, năm nhuận', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('localDate theo giờ địa phương của máy chủ', () => {
    expect(localDate(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01');
  });
});
