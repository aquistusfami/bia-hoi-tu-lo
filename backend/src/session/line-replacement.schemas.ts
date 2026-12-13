import { z } from 'zod';

// Đầu vào liên kết dòng thay thế (BR-C05) và chuyển phần mang nhầm đã dùng sang bàn nhận nhầm (BR-C09).
// docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.2.

// POST /api/order-lines/{id}/replaces: {id} là dòng mới (đổi món, làm lại), replacesId là dòng cũ.
export const linkReplacementSchema = z.object({
  replacesId: z.number().int().positive(),
});

// POST /api/order-lines/{id}/misserved-transfer (UC-C02 A8): {id} là dòng gốc ở phiên đúng.
export const misservedTransferSchema = z.object({
  targetSessionId: z.number().int().positive(),
  quantity: z
    .number()
    .int('Số lượng chuyển phải là số nguyên')
    .min(1, 'Số lượng chuyển phải ≥ 1'),
  version: z.number().int().min(0),
  note: z.string().trim().max(200).optional(),
});

export type LinkReplacementInput = z.infer<typeof linkReplacementSchema>;
export type MisservedTransferInput = z.infer<typeof misservedTransferSchema>;
