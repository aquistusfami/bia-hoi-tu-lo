import type { DbTx } from './prisma.service.js';

// BR-A13: catalog không đọc bảng của reservation (CLAUDE.md) và reservation đã import catalog,
// nên kiểm lượt đặt qua lớp trừu tượng này, cùng cách CurrentShift. ReservationModule cung cấp toàn cục.
export abstract class TableBookingGuard {
  // Bàn còn lượt Đã đặt (giờ nào cũng tính) thì ném ConflictException. Gọi sau khi đã khóa hàng của bàn.
  abstract assertNoBooking(tableId: number, tx: DbTx): Promise<void>;
}
