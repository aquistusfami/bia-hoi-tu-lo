import { Module } from '@nestjs/common';

// Đặt bàn: lượt đặt, bàn giữ (UC-A01–A03). TV2.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({})
export class ReservationModule {}
