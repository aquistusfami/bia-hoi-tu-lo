import { z } from 'zod';

// POST /api/sessions/{id}/return-requests (UC-E01 bước 5): mỗi dòng một số trả; dòng két tính theo chai (BR-E04).
// version là phiên bản dòng món client đang xem, khác thì 409 LINE_CHANGED.
export const returnRequestSchema = z.object({
  lines: z
    .array(
      z.object({
        orderLineId: z.number().int().positive(),
        quantity: z
          .number()
          .int('Số trả phải là số nguyên')
          .min(1, 'Số trả phải ≥ 1'),
        version: z.number().int().min(0),
      }),
    )
    .min(1, 'Chưa nhập đồ trả')
    .max(100)
    .refine(
      (lines) => new Set(lines.map((l) => l.orderLineId)).size === lines.length,
      'Mỗi dòng món chỉ ghi một lần',
    ),
});

// POST /api/return-requests/{id}/confirm (bước 7, A4): số quầy bia thực nhận, 0..số đã ghi.
export const confirmReturnSchema = z.object({
  confirmedQty: z
    .number()
    .int('Số nhận phải là số nguyên')
    .min(0, 'Số nhận phải ≥ 0'),
});

export type ReturnRequestInput = z.infer<typeof returnRequestSchema>;
export type ConfirmReturnInput = z.infer<typeof confirmReturnSchema>;
