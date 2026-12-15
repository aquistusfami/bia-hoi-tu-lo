import { z } from 'zod';
import { CANCEL_REASON_LABELS, type CancelReason } from './reservation.service.js';

const phone = z
  .string()
  .trim()
  .regex(/^0\d{9,10}$/, 'Số điện thoại phải bắt đầu bằng 0 và có 10–11 chữ số'); // BR-A01

const fields = {
  customerName: z.string().trim().min(1, 'Nhập tên khách').max(100), // BR-A01
  phone,
  guestCount: z.number().int('Số khách phải là số nguyên').min(1, 'Số khách phải ≥ 1').max(100),
  arrivalTime: z.coerce.date(), // BR-A01: giờ đến chưa qua, kiểm ở service
  note: z.string().trim().max(250).optional(),
  tableIds: z.array(z.number().int().positive()).min(1, 'Chọn ít nhất một bàn').max(10), // BR-A02
};

export const createReservationSchema = z.object(fields);

export const updateReservationSchema = z
  .object(fields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Không có thay đổi');

export const cancelReservationSchema = z.object({
  reason: z.enum(Object.keys(CANCEL_REASON_LABELS) as [CancelReason, ...CancelReason[]]), // BR-G05
  note: z.string().trim().max(250).optional(),
});

export const listReservationsSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD').optional(),
  q: z.string().trim().min(1).optional(),
});

export const availableTablesSchema = z.object({
  arrivalTime: z.coerce.date(),
  // Lượt đang sửa không tự chặn bàn của chính nó (BR-A05).
  excludeId: z.coerce.number().int().positive().optional(),
});
