import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ReservationPolicy } from './reservation.policy.js';
import { ReservationService } from './reservation.service.js';
import {
  createReservationSchema,
  type CreateReservationInput,
} from './reservation.schemas.js';

@Controller('reservations')
export class ReservationController {
  constructor(
    private readonly reservations: ReservationService,
  ) {}

  @Get()
  @Can(ReservationPolicy, 'manage')
  findAll() {
    return this.reservations.findAll();
  }

  @Get(':id')
  @Can(ReservationPolicy, 'manage')
  findById(@Param('id', ParseIntPipe) id: number) {
    return this.reservations.findById(id);
  }

  @Post()
  @Can(ReservationPolicy, 'manage')
  create(
    @Body({ schema: createReservationSchema })
    body: CreateReservationInput,
  ) {
    return this.reservations.create(body);
  }
}