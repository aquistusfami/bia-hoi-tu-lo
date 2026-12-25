import {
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
import { ReturnPolicy } from './return-request.policy.js';
import {
  type ConfirmReturnInput,
  confirmReturnSchema,
  type ItemsCheckedInput,
  itemsCheckedSchema,
  type ReturnRequestInput,
  returnRequestSchema,
} from './return-request.schemas.js';
import { ReturnRequestService } from './return-request.service.js';

// Trả đồ chai/lon/két (UC-E01 bước 4–7, A3–A5; BR-C08, BR-E02, BR-E04). Kiểm quyền ở backend (BR-G01).
@Controller()
export class ReturnRequestController {
  constructor(private readonly returns: ReturnRequestService) {}

  // Bước 4: danh sách kiểm đồ của phiên.
  @Get('sessions/:sessionId/returnable-lines')
  @Can(ReturnPolicy, 'check')
  listReturnable(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.returns.listReturnable(sessionId);
  }

  // Bước 5–6, A3.
  @Post('sessions/:sessionId/return-requests')
  @Can(ReturnPolicy, 'check')
  request(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: returnRequestSchema }) body: ReturnRequestInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.returns.request(user, sessionId, body, device);
  }

  // Kiểm đồ xong, thu ngân lập được tạm tính (BR-E02). Thu ngân kiểm hộ cần PIN quản ca.
  @Post('sessions/:sessionId/items-checked')
  @HttpCode(200)
  @Can(ReturnPolicy, 'check')
  markChecked(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: itemsCheckedSchema }) body: ItemsCheckedInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.returns.markChecked(user, sessionId, body, device);
  }

  // A5: khách giữ lại đồ.
  @Post('return-requests/:id/withdraw')
  @HttpCode(200)
  @Can(ReturnPolicy, 'check')
  withdraw(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Headers('user-agent') device?: string,
  ) {
    return this.returns.withdraw(user, id, device);
  }

  // Bước 6: màn quầy bia.
  @Get('return-requests/pending')
  @Can(ReturnPolicy, 'confirm')
  listPending() {
    return this.returns.listPending();
  }

  // Bước 7, A4.
  @Post('return-requests/:id/confirm')
  @HttpCode(200)
  @Can(ReturnPolicy, 'confirm')
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: confirmReturnSchema }) body: ConfirmReturnInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.returns.confirm(user, id, body, device);
  }
}
