import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { CredentialsService } from '../auth/credentials.service.js';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import { ShiftPolicy } from './shift.policy.js';
import { CashClosingService } from './cash-closing.service.js';
import { HandoverService } from './handover.service.js';
import { ShiftService } from './shift.service.js';

const receiveSchema = z.object({
  areaIds: z.array(z.number().int().positive()).max(50).default([]),
});

const submitSchema = z.object({
  expectedPreviewHash: z.string().min(1),
  intendedReceiverId: z.number().int().positive().optional(),
  note: z.string().trim().max(1000).optional(),
});
// A6 / UC-G04: duyệt trên thiết bị nhân viên thì kèm quản ca và PIN.
const pinSchema = z.object({ supervisorId: z.number().int().positive(), pin: z.string().regex(/^\d{4,6}$/) });
const approveSchema = z.object({ supervisorPin: pinSchema.optional() });
const reasonSchema = z.object({ reason: z.string().trim().min(1).max(500), supervisorPin: pinSchema.optional() });
const confirmSchema = z.object({ takeOver: z.boolean().default(false) });
const cashClosingSchema = z.object({ countedCash: z.number().int().min(0), explanation: z.string().trim().min(1).max(1000).optional() });
const addendumSchema = z.object({ content: z.string().trim().min(1).max(2000) });

@Controller('shifts')
export class ShiftController {
  constructor(
    private readonly shifts: ShiftService,
    private readonly handovers: HandoverService,
    private readonly credentials: CredentialsService,
    private readonly cash: CashClosingService,
    private readonly realtime: RealtimeGateway,
  ) {}

  // Người duyệt: quản ca đang đăng nhập, hoặc quản ca nhập PIN trên thiết bị này (UC-G04). Kiểm ở backend (BR-G01).
  private async approver(user: AuthUser, shiftId: number, pin: z.infer<typeof pinSchema> | undefined, device?: string) {
    if (pin) return this.credentials.verifySupervisorPin(pin.supervisorId, pin.pin, `shift:${shiftId}`, device);
    if (user.role === 'QUAN_CA') return user;
    throw new ForbiddenException('Cần quản ca duyệt');
  }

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
    const result = await this.shifts.receive(user, body.areaIds, device);
    // Nhận khu vực có thể đồng thời xác nhận biên bản bàn giao (BR-F05).
    if (result.created) this.realtime.notifyAllStaff('shift.changed', {});
    return result;
  }

  // UC-F02 bước 2–7: biên bản xem trước kèm previewHash.
  @Get('current/handover-preview')
  @Can(ShiftPolicy, 'handover')
  preview(@CurrentUser() user: AuthUser) {
    return this.handovers.preview(user);
  }

  // UC-F02 bước 8–11: gửi bàn giao, kết thúc ca.
  @Post('current/handover')
  @HttpCode(200)
  @Can(ShiftPolicy, 'handover')
  async submit(
    @CurrentUser() user: AuthUser,
    @Body({ schema: submitSchema }) body: z.infer<typeof submitSchema>,
    @Headers('user-agent') device?: string,
  ) {
    const result = await this.handovers.submit(user, body, device);
    this.realtime.notifyAllStaff('shift.changed', {});
    return result;
  }

  // UC-F03 bước 2–3: sổ thu và báo cáo chốt ca.
  @Get('current/cash-closing-preview')
  @Can(ShiftPolicy, 'closeCash')
  cashPreview(@CurrentUser() user: AuthUser) {
    return this.cash.preview(user);
  }

  // UC-F03 bước 4–6.
  @Post('current/cash-closing')
  @HttpCode(200)
  @Can(ShiftPolicy, 'closeCash')
  async cashSubmit(
    @CurrentUser() user: AuthUser,
    @Body({ schema: cashClosingSchema }) body: z.infer<typeof cashClosingSchema>,
    @Headers('user-agent') device?: string,
  ) {
    const result = await this.cash.submit(user, body.countedCash, body.explanation, device);
    this.realtime.notifyAllStaff('shift.changed', {});
    return result;
  }

  // UC-F03 bước 7: quản ca xem sổ thu của ca chờ duyệt.
  @Get(':id/cash-closing')
  @Can(ShiftPolicy, 'approve')
  cashDetail(@Param('id', ParseIntPipe) id: number) {
    return this.cash.detail(id);
  }

  // Người có thể nhận bàn giao (BR-F04: người nhận hoặc quản ca).
  @Get('receivers')
  @Can(ShiftPolicy, 'handover')
  receivers(@CurrentUser() user: AuthUser) {
    return this.handovers.listReceivers(user);
  }

  // Quản ca: ca chờ duyệt kết thúc (bước 17).
  @Get('handed-over')
  @Can(ShiftPolicy, 'approve')
  handedOver() {
    return this.handovers.listHandedOver();
  }

  @Get(':id/closure')
  @Can(ShiftPolicy, 'handover')
  closure(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.handovers.closure(user, id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Can(ShiftPolicy, 'handover')
  async approve(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: approveSchema }) body: z.infer<typeof approveSchema>,
    @Headers('user-agent') device?: string,
  ) {
    const result = await this.handovers.approve(await this.approver(user, id, body.supervisorPin, device), id, device);
    this.realtime.notifyAllStaff('shift.changed', {});
    return result;
  }

  // A5: từ chối kèm lý do.
  @Post(':id/reject')
  @HttpCode(200)
  @Can(ShiftPolicy, 'handover')
  async reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: reasonSchema }) body: z.infer<typeof reasonSchema>,
    @Headers('user-agent') device?: string,
  ) {
    const result = await this.handovers.reject(await this.approver(user, id, body.supervisorPin, device), id, body.reason, device);
    this.realtime.notifyAllStaff('shift.changed', {});
    return result;
  }
}

// UC-F02: biên bản bàn giao (nhận A8/A4, bổ sung A5).
@Controller('handovers')
export class HandoverController {
  constructor(private readonly handovers: HandoverService, private readonly realtime: RealtimeGateway) {}

  // Biên bản chờ mình nhận; quản ca thấy mọi biên bản chờ nhận.
  @Get('pending')
  @Can(ShiftPolicy, 'handover')
  pending(@CurrentUser() user: AuthUser) {
    return this.handovers.listPending(user);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @Can(ShiftPolicy, 'handover')
  async confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: confirmSchema }) body: z.infer<typeof confirmSchema>,
    @Headers('user-agent') device?: string,
  ) {
    const result = await this.handovers.confirm(user, id, body.takeOver, device);
    this.realtime.notifyAllStaff('shift.changed', {});
    return result;
  }

  @Post(':id/addenda')
  @HttpCode(200)
  @Can(ShiftPolicy, 'handover')
  async addAddendum(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: addendumSchema }) body: z.infer<typeof addendumSchema>,
    @Headers('user-agent') device?: string,
  ) {
    const result = await this.handovers.addAddendum(user, id, body.content, device);
    this.realtime.notifyAllStaff('shift.changed', {});
    return result;
  }
}
