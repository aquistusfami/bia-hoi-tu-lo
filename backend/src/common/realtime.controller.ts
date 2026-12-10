import { Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { RealtimeGateway } from './realtime.gateway.js';

// Cấp vé ngắn hạn cho kết nối WebSocket (BR-G01: mọi nhân viên đã đăng nhập đều dùng được).
@Controller('realtime')
export class RealtimeController {
  constructor(private readonly realtime: RealtimeGateway) {}

  @Post('ticket')
  @HttpCode(200)
  @Can.Anyone()
  issueTicket(@CurrentUser() user: AuthUser) {
    return this.realtime.issueTicket(user);
  }
}
