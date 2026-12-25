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

// POST /api/sessions/{id}/items-checked: thu ngân kiểm hộ thì kèm PIN quản ca (BR-E02, UC-G04); phục vụ, quản ca không gửi gì.
export const itemsCheckedSchema = z
  .object({
    supervisorId: z.number().int().positive(),
    pin: z.string().regex(/^\d{4,6}$/, 'PIN gồm 4–6 chữ số'),
    lineVersion: z.number().int(), // bản danh sách đã đọc cho khách
  })
  .partial()
  .optional();

export type ItemsCheckedInput = z.infer<typeof itemsCheckedSchema>;
export type ReturnRequestInput = z.infer<typeof returnRequestSchema>;
export type ConfirmReturnInput = z.infer<typeof confirmReturnSchema>;
