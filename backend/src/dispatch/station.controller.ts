import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import type { PrepStation } from '../generated/prisma/client.js';
import { DispatchPolicy } from './dispatch.policy.js';
import { DispatchService } from './dispatch.service.js';

const updateLineStatusSchema = z.object({
  action: z.enum(['START', 'READY', 'UNDO_READY']),
  qty: z.number().int().positive().optional(),
  qtyPrepared: z.number().int().positive().optional(),
}).refine((b) => b.action !== 'UNDO_READY' || b.qtyPrepared !== undefined, {
  message: 'Thiếu số đã báo xong đang thấy trên màn',
  path: ['qtyPrepared'],
});

const availabilitySchema = z.object({
  soldOut: z.boolean(),
});

function parseStation(raw: string): PrepStation {
  const upper = raw.toUpperCase();
  if (upper === 'KITCHEN' || upper === 'BAR') return upper;
  throw new BadRequestException('Trạm chế biến chỉ nhận KITCHEN hoặc BAR');
}

// UC-B02 (phiếu chờ, cập nhật trạng thái món) & UC-B03 (báo hết món).
@Controller()
export class StationController {
  constructor(private readonly dispatch: DispatchService) {}

  @Get('stations/:station/tickets')
  @Can(DispatchPolicy, 'operateStation')
  getTickets(@CurrentUser() user: AuthUser, @Param('station') station: string) {
    return this.dispatch.getStationTickets(parseStation(station), user);
  }

  @Get('stations/:station/ready-lines')
  @Can(DispatchPolicy, 'operateStation')
  getReadyLines(@CurrentUser() user: AuthUser, @Param('station') station: string) {
    return this.dispatch.getStationReadyLines(parseStation(station), user);
  }

  @Get('overdue-lines')
  @Can(DispatchPolicy, 'viewOverdue')
  getOverdueLines() {
    return this.dispatch.getOverdueLines();
  }

  @Patch('order-lines/:id/status')
  @Can(DispatchPolicy, 'operateStation')
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: updateLineStatusSchema }) body: z.infer<typeof updateLineStatusSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.dispatch.updateLineStatus(id, body.action, body.qty, user, device, body.qtyPrepared);
  }

  @Post('orders/:orderId/tickets/:station/reprint')
  @HttpCode(200)
  @Can(DispatchPolicy, 'operateStation')
  reprintTicket(
    @CurrentUser() user: AuthUser,
    @Param('orderId', ParseIntPipe) orderId: number,
    @Param('station') station: string,
  ) {
    return this.dispatch.reprintTicket(orderId, parseStation(station), user);
  }

  @Patch('menu-items/:id/availability')
  @Can(DispatchPolicy, 'operateStation')
  setAvailability(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: availabilitySchema }) body: z.infer<typeof availabilitySchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.dispatch.setMenuAvailability(id, body.soldOut, user, device);
  }
}
