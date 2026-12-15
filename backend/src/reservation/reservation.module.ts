import { Module } from '@nestjs/common';
import { ReservationController } from './reservation.controller.js';
import { ReservationRepository } from './reservation.repository.js';
import { ReservationService } from './reservation.service.js';
import { ReservationPolicy } from './reservation.policy.js';

@Module({
  controllers: [ReservationController],
  providers: [
    ReservationRepository,
    ReservationService,
    ReservationPolicy,
  ],
  exports: [ReservationService],
})
export class ReservationModule {}