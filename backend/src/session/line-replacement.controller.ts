import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import {
  type LinkReplacementInput,
  linkReplacementSchema,
  type MisservedTransferInput,
  misservedTransferSchema,
} from './line-replacement.schemas.js';
import { LineReplacementService } from './line-replacement.service.js';
import { ServiceLinePolicy } from './service-line.policy.js';

// Liên kết dòng thay thế (BR-C05) và chuyển phần mang nhầm đã dùng (BR-C09), UC-C02 bước 7, A7, A8.
// Quyền như gửi yêu cầu hủy: phục vụ, thu ngân, quản ca (BR-G01).
@Controller('order-lines/:lineId')
export class LineReplacementController {
  constructor(private readonly replacements: LineReplacementService) {}

  @Post('replaces')
  @HttpCode(200)
  @Can(ServiceLinePolicy, 'cancel')
  link(
    @CurrentUser() user: AuthUser,
    @Param('lineId', ParseIntPipe) lineId: number,
    @Body({ schema: linkReplacementSchema }) body: LinkReplacementInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.replacements.link(user, lineId, body, device);
  }

  @Post('misserved-transfer')
  @HttpCode(200)
  @Can(ServiceLinePolicy, 'cancel')
  transfer(
    @CurrentUser() user: AuthUser,
    @Param('lineId', ParseIntPipe) lineId: number,
    @Body({ schema: misservedTransferSchema }) body: MisservedTransferInput,
    @Headers('user-agent') device?: string,
  ) {
    return this.replacements.transferMisserved(user, lineId, body, device);
  }
}
