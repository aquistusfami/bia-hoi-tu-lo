import { Body, Controller, Headers, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { SessionLifecyclePolicy } from './session-lifecycle.policy.js';
import {
  TRANSFER_REASON_LABELS,
  SessionTransferService,
  type TransferReason,
} from './session-transfer.service.js';

const transferSchema = z.object({
  fromTableId: z.number().int().positive(),
  toTableId: z.number().int().positive(),
  reason: z.enum(Object.keys(TRANSFER_REASON_LABELS) as [TransferReason, ...TransferReason[]]), // BR-G05
  note: z.string().trim().max(250).optional(),
});

// Chuyển bàn (UC-D01). Nhân viên lấy từ token đăng nhập, thiết bị từ header (BR-G01, BR-G05).
@Controller('sessions')
export class SessionTransferController {
  constructor(private readonly transfers: SessionTransferService) {}

  @Post(':sessionId/transfer-table')
  @Can(SessionLifecyclePolicy, 'transfer')
  @HttpCode(200)
  transfer(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: transferSchema }) body: z.infer<typeof transferSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.transfers.transfer(sessionId, body, user, device);
  }
}  
