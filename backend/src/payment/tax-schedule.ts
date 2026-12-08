// Lập bảng hiệu lực dự kiến khi thêm thuế suất (UC-H01 bước 3–5, BR-H02, BR-H13).
// Hàm thuần: ngày dạng 'YYYY-MM-DD' (so sánh chuỗi đúng thứ tự thời gian), không đọc CSDL, không lấy giờ hệ thống.

export type IsoDate = string;

export interface ScheduledRate {
  id: number;
  rate: number; // phần trăm
  validFrom: IsoDate;
  validTo: IsoDate | null;
}

export interface NewRate {
  rate: number;
  validFrom: IsoDate;
  validTo: IsoDate | null;
}

export interface TaxSchedulePlan {
  /** Mức bị thay: đặt ngày kết thúc = ngày bắt đầu mới − 1 ngày. */
  truncate: {
    id: number;
    oldValidTo: IsoDate | null;
    newValidTo: IsoDate;
  } | null;
  /** Mức mới, và mức nối tiếp cùng thuế suất cũ nếu mức mới có ngày kết thúc (bước 4). */
  create: NewRate[];
}

export class TaxScheduleError extends Error {
  constructor(
    readonly field: 'rate' | 'validFrom' | 'validTo',
    message: string,
  ) {
    super(message);
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: string): boolean {
  if (!ISO.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(day: IsoDate, n: number): IsoDate {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Ngày theo giờ địa phương của máy chủ (BR-G10; Docker Compose đặt TZ=Asia/Ho_Chi_Minh). */
export function localDate(at: Date): IsoDate {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
}

/**
 * UC-H01 bước 3–5. existing: mọi thuế suất của một nhóm; today: ngày hiện tại của máy chủ.
 * Ném TaxScheduleError (A1) nếu dữ liệu sai hoặc bảng dự kiến bị chồng, bị hở.
 */
export function planNewRate(
  existing: ScheduledRate[],
  input: NewRate,
  today: IsoDate,
): TaxSchedulePlan {
  // Bước 3: kiểm tra dữ liệu cơ bản.
  if (!Number.isFinite(input.rate) || input.rate < 0 || input.rate > 100) {
    throw new TaxScheduleError('rate', 'Thuế suất phải trong khoảng 0–100%');
  }
  if (Math.round(input.rate * 100) !== input.rate * 100) {
    throw new TaxScheduleError('rate', 'Thuế suất tối đa 2 chữ số thập phân');
  }
  if (!isIsoDate(input.validFrom))
    throw new TaxScheduleError('validFrom', 'Ngày bắt đầu không hợp lệ');
  // BR-H13: thuế suất tính theo ngày, nên mức bắt đầu từ hôm nay sẽ áp ngược vào hóa đơn đã thanh toán
  // trong ngày khi tính lại thuế từ issuedAt + tax_rate. Chỉ cho bắt đầu từ ngày mai.
  if (input.validFrom <= today)
    throw new TaxScheduleError('validFrom', 'Ngày bắt đầu phải từ ngày mai');
  if (input.validTo != null) {
    if (!isIsoDate(input.validTo))
      throw new TaxScheduleError('validTo', 'Ngày kết thúc không hợp lệ');
    if (input.validTo < input.validFrom)
      throw new TaxScheduleError(
        'validTo',
        'Ngày kết thúc không được sớm hơn ngày bắt đầu',
      );
  }

  // Bước 4: bảng hiệu lực dự kiến.
  const projected = existing.map((r) => ({ ...r }));
  let truncate: TaxSchedulePlan['truncate'] = null;
  const create: NewRate[] = [];

  const covering = projected.find(
    (r) =>
      r.validFrom < input.validFrom &&
      (r.validTo == null || r.validTo >= input.validFrom),
  );
  if (covering) {
    const newValidTo = addDays(input.validFrom, -1);
    truncate = { id: covering.id, oldValidTo: covering.validTo, newValidTo };
    if (
      input.validTo != null &&
      (covering.validTo == null || covering.validTo > input.validTo)
    ) {
      create.push({
        rate: covering.rate,
        validFrom: addDays(input.validTo, 1),
        validTo: covering.validTo,
      });
    }
    covering.validTo = newValidTo;
  }
  create.unshift({ ...input });

  // Bước 5: không chồng, không hở từ mức đầu tiên; mức cuối không có ngày kết thúc.
  const all = [...projected, ...create].sort((a, b) =>
    a.validFrom.localeCompare(b.validFrom),
  );
  for (let i = 1; i < all.length; i++) {
    const prev = all[i - 1];
    const cur = all[i];
    if (prev.validTo == null || prev.validTo >= cur.validFrom) {
      throw new TaxScheduleError(
        'validFrom',
        `Chồng khoảng hiệu lực với mức ${cur.rate}% từ ${cur.validFrom}; sửa mức đã lên lịch trước (A2)`,
      );
    }
    if (addDays(prev.validTo, 1) !== cur.validFrom) {
      throw new TaxScheduleError(
        'validFrom',
        `Nhóm bị hở thuế suất từ ${addDays(prev.validTo, 1)} đến ${addDays(cur.validFrom, -1)}`,
      );
    }
  }
  const last = all[all.length - 1];
  if (last.validTo != null) {
    throw new TaxScheduleError(
      'validTo',
      `Nhóm không còn thuế suất sau ${last.validTo}; bỏ ngày kết thúc hoặc thêm mức tiếp theo`,
    );
  }

  return { truncate, create };
}
