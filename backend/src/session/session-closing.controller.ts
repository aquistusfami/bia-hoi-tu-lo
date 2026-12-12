import { Body, Controller, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { SessionClosingService } from './session-closing.service.js';
import { SessionLifecyclePolicy } from './session-lifecycle.policy.js';

const closeSessionSchema = z.object({
  guestsLeft: z.boolean(), // UC-F04 bước 3–4: nhân viên xác nhận khách đã rời bàn
});

// Kết thúc phiên (UC-F04) và dọn bàn (UC-F05). Nhân viên lấy từ token đăng nhập (BR-G01).
@Controller()
export class SessionClosingController {
  constructor(private readonly closing: SessionClosingService) {}

  @Post('sessions/:sessionId/close')
  @Can(SessionLifecyclePolicy, 'close')
  close(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: closeSessionSchema }) body: z.infer<typeof closeSessionSchema>,
  ) {
    return this.closing.close(sessionId, body.guestsLeft, user);
  }

  @Post('tables/:tableId/cleaned')
  @Can(SessionLifecyclePolicy, 'clean')
  @HttpCode(204)
  async markCleaned(@CurrentUser() user: AuthUser, @Param('tableId', ParseIntPipe) tableId: number): Promise<void> {
    await this.closing.markTableCleaned(tableId, user);
  }
}
