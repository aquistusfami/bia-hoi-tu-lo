import { Injectable } from '@nestjs/common';

// BR-G10: mọi mốc thời gian lấy theo đồng hồ máy chủ, không nhận giờ từ thiết bị.
// Tiêm ClockService thay vì gọi new Date() để kiểm thử giả lập được thời gian.
@Injectable()
export class ClockService {
  now(): Date {
    return new Date();
  }
}
