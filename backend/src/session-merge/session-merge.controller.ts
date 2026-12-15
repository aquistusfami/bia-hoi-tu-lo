import { Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { SessionLifecyclePolicy } from '../session/session-lifecycle.policy.js';
import { SessionGroupService } from '../session/session-group.service.js';
import { TRANSFER_REASON_LABELS, type TransferReason } from '../session/session-transfer.service.js';
import { SessionMergeService } from './session-merge.service.js';

const attachSchema = z.object({
  tableIds: z.array(z.number().int().positive()).min(1).max(20),
  reason: z.enum(Object.keys(TRANSFER_REASON_LABELS) as [TransferReason, ...TransferReason[]]), // BR-G05
  note: z.string().trim().max(250).optional(),
});

const mergeSchema = z.object({
  mergeSessionId: z.number().int().positive(),
  customersConfirmed: z.boolean(),
});

// Ghép thêm bàn và gộp phiên (UC-D02). Quyền như chuyển bàn (UC-D01): phục vụ, thu ngân, quản ca.
@Controller('sessions')
export class SessionMergeController {
  constructor(
    private readonly groups: SessionGroupService,
    private readonly merges: SessionMergeService,
  ) {}

  @Post(':sessionId/attach-tables')
  @Can(SessionLifecyclePolicy, 'transfer')
  @HttpCode(200)
  attach(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: attachSchema }) body: z.infer<typeof attachSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.groups.attachTables(sessionId, body, user, device);
  }

  @Get(':sessionId/merge-preview')
  @Can(SessionLifecyclePolicy, 'transfer')
  preview(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.merges.preview(sessionId);
  }

  @Post(':sessionId/merge')
  @Can(SessionLifecyclePolicy, 'transfer')
  @HttpCode(200)
  merge(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: mergeSchema }) body: z.infer<typeof mergeSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.merges.merge(sessionId, body, user, device);
  }
}
