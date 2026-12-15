import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { SessionLifecyclePolicy } from './session-lifecycle.policy.js';
import { SessionLifecycleService } from './session-lifecycle.service.js';

const openSessionSchema = z.object({
  guestCount: z.number().int().min(1),
  tableIds: z.array(z.number().int().positive()).min(1).max(20),
});

@Controller('sessions')
export class SessionLifecycleController {
  constructor(
    private readonly lifecycle: SessionLifecycleService,
  ) {}

  @Post()
  @Can(SessionLifecyclePolicy, 'open')
  open(
    @CurrentUser() user: AuthUser,
    @Body({ schema: openSessionSchema })
    body: z.infer<typeof openSessionSchema>,
  ) {
    return this.lifecycle.open(body, user);
  }

  @Post('from-reservation/:reservationId')
  @Can(SessionLifecyclePolicy, 'open')
  openFromReservation(
    @CurrentUser() user: AuthUser,
    @Param('reservationId', ParseIntPipe)
    reservationId: number,
  ) {
    return this.lifecycle.openFromReservation(
      reservationId,
      user,
    );
  }
}