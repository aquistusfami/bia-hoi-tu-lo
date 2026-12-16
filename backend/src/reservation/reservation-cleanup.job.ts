import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ReservationService } from './reservation.service.js';

// BR-G07: mỗi ngày xóa SĐT và rút gọn tên của lượt đặt đã kết thúc quá P12 ngày.
@Injectable()
export class ReservationCleanupJob {
  private readonly log = new Logger(ReservationCleanupJob.name);

  constructor(private readonly reservations: ReservationService) {}

  @Interval(24 * 60 * 60_000)
  async run(): Promise<void> {
    try {
      const count = await this.reservations.purgeExpiredPhones();
      if (count > 0) this.log.log(`${count} lượt đặt quá P12 đã xóa SĐT`);
    } catch (err) {
      // Lỗi một lần không được làm dừng máy chủ; hôm sau chạy lại.
      this.log.error('Không dọn được SĐT lượt đặt quá P12', err instanceof Error ? err.stack : String(err));
    }
  }
}
