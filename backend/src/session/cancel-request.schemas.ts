import { z } from 'zod';

// Đầu vào UC-C02 (docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.2). version là phiên bản dòng món client đang xem,
// khác thì 409 LINE_CHANGED.

/** BR-C06: sáu lý do hủy, đổi, trả. */
export const CANCEL_REASONS = [
  'Khách đổi ý',
  'Hết món',
  'Ghi nhầm',
  'Lỗi chất lượng',
  'Phục vụ nhầm',
  'Khác',
] as const;

/**
 * Lý do + ghi chú → chuỗi lưu vào cột reason. "Khác" bắt buộc ghi chú và lưu "Khác: <ghi chú>";
 * lý do khác có ghi chú thì lưu "<lý do>: <ghi chú>".
 */
const reasonFields = {
  reason: z.enum(CANCEL_REASONS, {
    error: 'Lý do phải chọn từ danh sách (BR-C06)',
  }),
  note: z.string().trim().max(200).optional(),
};

const noteGiven = (v: { reason: string; note?: string }) =>
  v.reason !== 'Khác' || !!v.note;
const noteRequired = {
  message: 'Chọn lý do "Khác" thì phải ghi chú',
  path: ['note'],
};

const withReasonText = <T extends { reason: string; note?: string }>(v: T) => ({
  ...v,
  reasonText: v.note ? `${v.reason}: ${v.note}` : v.reason,
});

const positiveInt = (label: string) =>
  z.number().int(`${label} phải là số nguyên`).min(1, `${label} phải ≥ 1`);

const supervisorFields = {
  supervisorId: z.number().int().positive(),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN gồm 4–6 chữ số'),
};

// POST /api/order-lines/{id}/cancel-requests (bước 1–4, A4).
export const createCancelSchema = z
  .object({
    quantity: positiveInt('Số lượng hủy'),
    version: z.number().int().min(0),
    ...reasonFields,
  })
  .refine(noteGiven, noteRequired)
  .transform(withReasonText);

// POST /api/cancel-requests/{id}/station-response (bước 5, A2, A3, A5).
export const stationResponseSchema = z.object({
  stoppableQty: z.number().int('Số dừng được phải là số nguyên').min(0),
  finished: z.boolean().default(false),
});

// POST /api/cancel-requests/{id}/decision (A3.1, A3.2): keep = khách giữ món.
export const decisionSchema = z.object({ keep: z.boolean() });

// POST /api/cancel-requests/{id}/approval (A3.2, A4, A5 + UC-G04).
export const approvalSchema = z.object({
  ...supervisorFields,
  approved: z.boolean(),
});

// POST /api/order-lines/{id}/waive (A7, A8 + UC-G04, BR-C10).
export const waiveSchema = z
  .object({
    quantity: positiveInt('Số lượng miễn tiền'),
    version: z.number().int().min(0),
    ...reasonFields,
    ...supervisorFields,
  })
  .refine(noteGiven, noteRequired)
  .transform(withReasonText);

export type CreateCancelInput = z.output<typeof createCancelSchema>;
export type StationResponseInput = z.output<typeof stationResponseSchema>;
export type DecisionInput = z.output<typeof decisionSchema>;
export type ApprovalInput = z.output<typeof approvalSchema>;
export type WaiveInput = z.output<typeof waiveSchema>;
