import { Module } from '@nestjs/common';

// Điều phối bếp/quầy: phiếu bếp/quầy (UC-B02, B03). TV3.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({})
export class DispatchModule {}
