import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { type ServeInput, serveSchema } from './serve.schemas.js';
import { ServeService } from './serve.service.js';
import { ServiceLinePolicy } from './service-line.policy.js';

// Phục vụ món (UC-C01), mục 3.2 nhom-c-phan-tich-thiet-ke.md. Kiểm quyền ở backend (BR-G01).
@Controller()
export class ServeController {
  constructor(private readonly serveService: ServeService) {}

  // Bước 2–3: dòng chờ phục vụ của phiên.
  @Get('sessions/:sessionId/serve-lines')
  @Can(ServiceLinePolicy, 'serve')
  list(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.serveService.listServable(sessionId);
  }

  // Bước 4–7, A1, A2, A5.
  @Post('order-lines/:lineId/serve')
  @HttpCode(200)
  @Can(ServiceLinePolicy, 'serve')
  serve(
    @CurrentUser() user: AuthUser,
    @Param('lineId', ParseIntPipe) lineId: number,
    @Body({ schema: serveSchema }) body: ServeInput,
  ) {
    return this.serveService.serve(user, lineId, body);
  }
}
