import { Body, Controller, Get, Headers, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { ShiftPolicy } from './shift.policy.js';
import { ShiftService } from './shift.service.js';

const receiveSchema = z.object({
  areaIds: z.array(z.number().int().positive()).max(50).default([]),
});

@Controller('shifts')
export class ShiftController {
  constructor(private readonly shifts: ShiftService) {}

  // UC-F01 bước 3: khu vực kèm tình trạng trống / chờ bàn giao / đang có người phụ trách.
  @Get('areas')
  @Can(ShiftPolicy, 'receive')
  areas() {
    return this.shifts.listAreas();
  }

  // Ca đang mở của người gọi; shift = null nếu chưa nhận ca (bọc trong object vì Nest trả null thành thân rỗng).
  @Get('current')
  @Can(ShiftPolicy, 'receive')
  async current(@CurrentUser() user: AuthUser) {
    return { shift: (await this.shifts.getCurrentShift(user.id)) ?? null };
  }

  // UC-F01 bước 6–9. Đã có ca mở thì trả ca đó (A5), không tạo mới.
  @Post()
  @HttpCode(200)
  @Can(ShiftPolicy, 'receive')
  async receive(
    @CurrentUser() user: AuthUser,
    @Body({ schema: receiveSchema }) body: z.infer<typeof receiveSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.shifts.receive(user, body.areaIds, device);
  }
}
