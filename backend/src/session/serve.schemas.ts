import { z } from 'zod';

// POST /api/order-lines/{id}/serve (UC-C01 bước 10). Số lượng nguyên ≥ 1 (A2);
// version là phiên bản dòng món client đang xem, khác thì 409 LINE_CHANGED (A5).
export const serveSchema = z.object({
  quantity: z
    .number()
    .int('Số lượng phục vụ phải là số nguyên')
    .min(1, 'Số lượng phục vụ phải ≥ 1'),
  version: z.number().int().min(0),
});

export type ServeInput = z.infer<typeof serveSchema>;
