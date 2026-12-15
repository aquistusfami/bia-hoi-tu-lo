
import { z } from 'zod';

export const createReservationSchema = z.object({
  customerName: z.string().trim().min(1),
  phone: z.string().trim().min(1),
  guestCount: z.number().int().positive(),
  arrivalTime: z.iso.datetime({ offset: true }),
  note: z.string().trim().optional(),
  tableIds: z.array(z.number().int().positive())
    .min(1)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'Danh sách bàn không được trùng lặp',
    ),
});

export type CreateReservationInput = z.infer<
  typeof createReservationSchema
>;
