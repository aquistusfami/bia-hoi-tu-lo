import { Module } from '@nestjs/common';

// Ca & đối soát: ca, khu vực nhận, bàn giao, chốt ca (UC-F01–F03). TV1.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({})
export class ShiftModule {}
