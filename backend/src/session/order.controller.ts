import { Body, Controller, Delete, Get, Headers, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { OrderLineService } from './order-line.service.js';
import { OrderService } from './order.service.js';
import { SessionPolicy } from './session.policy.js';

const draftLineSchema = z.object({
  saleUnitId: z.number().int().positive(),
  qtyOrdered: z.number().int('Số lượng phải là số nguyên').positive('Số lượng phải > 0'),
  note: z.string().trim().max(250).nullable().optional(),
});

const updateDraftLineSchema = z.object({
  qtyOrdered: z.number().int().positive().optional(),
  note: z.string().trim().max(250).nullable().optional(),
});

const submitOrderSchema = z.object({
  orderId: z.number().int().positive().optional(),
  lines: z.array(draftLineSchema).optional(),
  confirmedReadBack: z.boolean(),
  requestKey: z.string().trim().min(1).max(100).optional(),
});

// UC-B01 (gọi món, gọi thêm, gửi bếp/quầy) & UC-B04 (món sẵn sàng chờ mang ra).
@Controller()
export class OrderController {
  constructor(
    private readonly orderService: OrderService,
    private readonly orderLines: OrderLineService,
  ) {}

  @Get('sessions/open')
  @Can(SessionPolicy, 'viewOpenSessions')
  getOpenSessions(@CurrentUser() user: AuthUser) {
    return this.orderService.getOpenSessionsForStaff(user);
  }

  @Get('sessions/:sessionId/orders')
  @Can(SessionPolicy, 'order')
  getSessionOrders(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.orderService.getSessionOrders(sessionId);
  }

  @Post('sessions/:sessionId/draft-lines')
  @Can(SessionPolicy, 'order')
  addDraftLine(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: draftLineSchema }) body: z.infer<typeof draftLineSchema>,
  ) {
    return this.orderService.addDraftLine(sessionId, body, user);
  }

  @Patch('order-lines/:lineId')
  @Can(SessionPolicy, 'order')
  updateDraftLine(
    @CurrentUser() user: AuthUser,
    @Param('lineId', ParseIntPipe) lineId: number,
    @Body({ schema: updateDraftLineSchema }) body: z.infer<typeof updateDraftLineSchema>,
  ) {
    return this.orderService.updateDraftLine(lineId, body, user);
  }

  @Delete('order-lines/:lineId')
  @Can(SessionPolicy, 'order')
  deleteDraftLine(@CurrentUser() user: AuthUser, @Param('lineId', ParseIntPipe) lineId: number) {
    return this.orderService.deleteDraftLine(lineId, user);
  }

  @Post('sessions/:sessionId/orders/submit')
  @Can(SessionPolicy, 'order')
  submitOrder(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: submitOrderSchema }) body: z.infer<typeof submitOrderSchema>,
    @Headers('idempotency-key') idempotencyHeader?: string,
  ) {
    const requestKey = idempotencyHeader?.trim() || body.requestKey || '';
    return this.orderService.submitOrder(
      sessionId,
      {
        orderId: body.orderId,
        lines: body.lines,
        confirmedReadBack: body.confirmedReadBack,
        requestKey,
      },
      user,
    );
  }

  @Get('areas/:areaId/ready-lines')
  @Can(SessionPolicy, 'viewReadyLines')
  getReadyLinesByArea(@CurrentUser() user: AuthUser, @Param('areaId', ParseIntPipe) areaId: number) {
    return this.orderLines.findReadyLines(user, areaId);
  }

  @Get('ready-lines')
  @Can(SessionPolicy, 'viewReadyLines')
  getReadyLines(@CurrentUser() user: AuthUser) {
    return this.orderLines.findReadyLines(user);
  }
}
