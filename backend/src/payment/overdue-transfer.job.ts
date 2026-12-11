import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PaymentService } from './payment.service.js';

// BR-E11, UC-E02 A1.4: mỗi phút tìm chuyển khoản Chờ xác nhận quá P08 và báo quản ca.
// Còn Chờ xác nhận thì phút sau báo lại: WebSocket không giữ tin cho quản ca đang mất kết nối.
@Injectable()
export class OverdueTransferJob {
  private readonly log = new Logger(OverdueTransferJob.name);

  constructor(private readonly payments: PaymentService) {}

  @Interval(60_000)
  async run(): Promise<void> {
    try {
      const count = await this.payments.flagOverdueTransfers();
      if (count > 0) this.log.warn(`${count} giao dịch chuyển khoản chờ xác nhận quá P08`);
    } catch (err) {
      // Lỗi một lần (ví dụ mất kết nối CSDL) không được làm dừng máy chủ; phút sau chạy lại.
      this.log.error('Không kiểm tra được chuyển khoản quá P08', err instanceof Error ? err.stack : String(err));
    }
  }
}
