import { Body, Controller, Headers, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { SessionLifecyclePolicy } from './session-lifecycle.policy.js';
import { SessionLifecycleService } from './session-lifecycle.service.js';

const openSessionSchema = z.object({
  guestCount: z.number().int('Số khách phải là số nguyên').min(1, 'Số khách phải ≥ 1'), // BR-A10, UC-A04 A6
  tableIds: z.array(z.number().int().positive()).min(1, 'Chọn ít nhất một bàn').max(20),
});

const fromReservationSchema = z.object({
  reservationId: z.number().int().positive(),
});

// Đón khách, mở phiên (UC-A04). Nhân viên phụ trách lấy từ token đăng nhập, không nhận từ giao diện (BR-G01).
@Controller('sessions')
export class SessionLifecycleController {
  constructor(private readonly lifecycle: SessionLifecycleService) {}

  @Post()
  @Can(SessionLifecyclePolicy, 'open')
  open(@CurrentUser() user: AuthUser, @Body({ schema: openSessionSchema }) body: z.infer<typeof openSessionSchema>) {
    return this.lifecycle.open(body, user);
  }

  // UC-A04 A1: khách đã đặt đến, mở phiên từ lượt đặt (BR-A08, BR-A09).
  @Post('from-reservation')
  @Can(SessionLifecyclePolicy, 'open')
  openFromReservation(
    @CurrentUser() user: AuthUser,
    @Body({ schema: fromReservationSchema }) body: z.infer<typeof fromReservationSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.lifecycle.openFromReservation(body.reservationId, user, device);
  }
}
