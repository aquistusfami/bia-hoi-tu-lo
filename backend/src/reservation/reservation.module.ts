import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { PhoneCipher } from './phone-cipher.js';
import { ReservationCleanupJob } from './reservation-cleanup.job.js';
import { ReservationController } from './reservation.controller.js';
import { ReservationPolicy } from './reservation.policy.js';
import { ReservationRepository } from './reservation.repository.js';
import { ReservationService } from './reservation.service.js';

// Đặt bàn: lượt đặt, bàn giữ (UC-A01–A03). TV2.
// Phụ thuộc giữa module theo docs/uml/kien-truc-goi.puml; gọi module khác qua service được export.
@Module({
  imports: [AuditModule, CatalogModule],
  controllers: [ReservationController],
  providers: [PhoneCipher, ReservationCleanupJob, ReservationPolicy, ReservationRepository, ReservationService],
  // SessionModule dùng: bàn giữ (BR-A04), nhận khách đã đặt (UC-A04).
  exports: [ReservationService],
})
export class ReservationModule {}
