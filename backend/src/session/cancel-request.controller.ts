import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { DispatchPolicy } from '../dispatch/dispatch.policy.js';
import type { PrepStation } from '../generated/prisma/client.js';
import {
  type ApprovalInput,
  approvalSchema,
  type CreateCancelInput,
  createCancelSchema,
  type DecisionInput,
  decisionSchema,
  type StationResponseInput,
  stationResponseSchema,
  type WaiveInput,
  waiveSchema,
} from './cancel-request.schemas.js';
import { CancelRequestService } from './cancel-request.service.js';
import { ServiceLinePolicy } from './service-line.policy.js';

function parseStation(raw: string): PrepStation {
  const upper = raw.toUpperCase();
  if (upper === 'KITCHEN' || upper === 'BAR') return upper;
  throw new BadRequestException('Trạm chế biến chỉ nhận KITCHEN hoặc BAR');
}

// Đổi, hủy món, xử lý sự cố món (UC-C02), mục 3.2 nhom-c-phan-tich-thiet-ke.md. Kiểm quyền ở backend (BR-G01).
// Route bếp/quầy đặt ở đây (không sửa StationController của TV3), phân quyền bằng DispatchPolicy.operateStation;
// service kiểm thêm đúng trạm của món. Route duyệt, miễn tiền dùng quyền cancel; PIN quản ca kiểm trong service (UC-G04).
@Controller()
export class CancelRequestController {
  constructor(private readonly cancels: CancelRequestService) {}

  @Get('sessions/:sessionId/cancel-requests')
  @Can(ServiceLinePolicy, 'cancel')
  listBySession(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.cancels.listBySession(sessionId);
  }

  // Bước 1–4, A1, A4.
  @Post('order-lines/:lineId/cancel-requests')
  @Can(ServiceLinePolicy, 'cancel')
  create(
    @CurrentUser() user: AuthUser,
    @Param('lineId', ParseIntPipe) lineId: number,
    @Body({ schema: createCancelSchema }) body: CreateCancelInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.cancels.create(user, lineId, body, device);
  }

  // A3.1, A3.2: khách giữ món hay vẫn hủy.
  @Post('cancel-requests/:id/decision')
  @HttpCode(200)
  @Can(ServiceLinePolicy, 'cancel')
  decide(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: decisionSchema }) body: DecisionInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.cancels.decide(user, id, body, device);
  }

  // A3.2, A4, A5 + UC-G04.
  @Post('cancel-requests/:id/approval')
  @HttpCode(200)
  @Can(ServiceLinePolicy, 'cancel')
  approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: approvalSchema }) body: ApprovalInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.cancels.approve(user, id, body, device);
  }

  // A7, A8 + UC-G04, BR-C10.
  @Post('order-lines/:lineId/waive')
  @HttpCode(200)
  @Can(ServiceLinePolicy, 'cancel')
  waive(
    @CurrentUser() user: AuthUser,
    @Param('lineId', ParseIntPipe) lineId: number,
    @Body({ schema: waiveSchema }) body: WaiveInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.cancels.waive(user, lineId, body, device);
  }

  // Bước 4 phía bếp/quầy.
  @Get('stations/:station/cancel-requests')
  @Can(DispatchPolicy, 'operateStation')
  listForStation(
    @CurrentUser() user: AuthUser,
    @Param('station') station: string,
  ) {
    return this.cancels.findPendingForStation(user, parseStation(station));
  }

  // Bước 5, A2, A3, A5.
  @Post('cancel-requests/:id/station-response')
  @HttpCode(200)
  @Can(DispatchPolicy, 'operateStation')
  respond(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: stationResponseSchema }) body: StationResponseInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.cancels.respondAsStation(user, id, body, device);
  }
}
