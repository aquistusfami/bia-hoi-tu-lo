import { Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { ReservationPolicy } from './reservation.policy.js';
import {
  availableTablesSchema,
  cancelReservationSchema,
  createReservationSchema,
  listReservationsSchema,
  updateReservationSchema,
} from './reservation.schemas.js';
import { ReservationService } from './reservation.service.js';

// Đặt bàn (UC-A01), sửa/hủy (UC-A02), gia hạn/không đến (UC-A03). Nhân viên lấy từ token, thiết bị từ header (BR-G01, BR-G05).
@Controller('reservations')
export class ReservationController {
  constructor(private readonly reservations: ReservationService) {}

  @Get()
  @Can(ReservationPolicy, 'read')
  list(
    @CurrentUser() user: AuthUser,
    @Query({ schema: listReservationsSchema }) query: z.infer<typeof listReservationsSchema>,
  ) {
    return this.reservations.list(query, user);
  }

  @Get('available')
  @Can(ReservationPolicy, 'read')
  available(@Query({ schema: availableTablesSchema }) query: z.infer<typeof availableTablesSchema>) {
    return this.reservations.available(query.arrivalTime, query.excludeId);
  }

  @Get('held-tables')
  @Can(ReservationPolicy, 'read')
  heldTables() {
    return this.reservations.heldTables();
  }

  @Post()
  @Can(ReservationPolicy, 'manage')
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createReservationSchema }) body: z.infer<typeof createReservationSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.reservations.create(body, user, device);
  }

  @Patch(':id')
  @Can(ReservationPolicy, 'manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: updateReservationSchema }) body: z.infer<typeof updateReservationSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.reservations.update(id, body, user, device);
  }

  @Post(':id/cancel')
  @Can(ReservationPolicy, 'manage')
  @HttpCode(200)
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: cancelReservationSchema }) body: z.infer<typeof cancelReservationSchema>,
    @Headers('user-agent') device?: string,
  ) {
    await this.reservations.cancel(id, body.reason, body.note, user, device);
  }

  @Post(':id/extend')
  @Can(ReservationPolicy, 'manage')
  @HttpCode(200)
  async extend(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Headers('user-agent') device?: string,
  ) {
    await this.reservations.extend(id, user, device);
  }

  @Post(':id/no-show')
  @Can(ReservationPolicy, 'manage')
  @HttpCode(200)
  async noShow(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Headers('user-agent') device?: string,
  ) {
    await this.reservations.noShow(id, user, device);
  }
}
