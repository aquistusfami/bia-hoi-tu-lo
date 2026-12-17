import { Body, Controller, Get, Headers, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { AccountService } from './account.service.js';
import type { AuthUser } from './auth-user.js';
import { AccountPolicy } from './role.policy.js';

const role = z.enum(['PHUC_VU', 'BEP', 'QUAY_BIA', 'THU_NGAN', 'QUAN_CA']);
// shortcut: BR-G02 chỉ quy định PIN; mật khẩu tạm yêu cầu ≥ 8 ký tự, đổi khi nhóm chốt định dạng.
const password = z.string().min(8, 'Mật khẩu ít nhất 8 ký tự').max(100);
const pin = z.string().regex(/^\d{4,6}$/, 'PIN gồm 4–6 chữ số'); // BR-G02

const createSchema = z.object({
  username: z.string().trim().min(3).max(50).regex(/^[a-zA-Z0-9._]+$/, 'Tên đăng nhập chỉ gồm chữ, số, dấu chấm, gạch dưới'),
  fullName: z.string().trim().min(1).max(100),
  role,
  password,
  pin: pin.optional(),
});
const updateSchema = z.object({
  fullName: z.string().trim().min(1).max(100).optional(),
  role: role.optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
});
const resetSchema = z.object({ unlock: z.boolean().optional(), password: password.optional(), pin: pin.optional() });

// UC-G02 Quản lý tài khoản, vai trò.
@Controller('accounts')
export class AccountController {
  constructor(private readonly accounts: AccountService) {}

  @Get()
  @Can(AccountPolicy, 'manage')
  list() {
    return this.accounts.list();
  }

  // UC-G04 bước 2: quản ca chọn tên mình trên hộp duyệt ở thiết bị nhân viên.
  @Get('supervisors')
  @Can(AccountPolicy, 'listSupervisors')
  supervisors(@Query('onDuty') onDuty?: string) {
    return this.accounts.listSupervisors(onDuty === 'true');
  }

  @Post()
  @Can(AccountPolicy, 'manage')
  create(@CurrentUser() user: AuthUser, @Body({ schema: createSchema }) body: z.infer<typeof createSchema>, @Headers('user-agent') device?: string) {
    return this.accounts.create(user, body, device);
  }

  @Patch(':id')
  @Can(AccountPolicy, 'manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.accounts.update(user, id, body, device);
  }

  @Post(':id/reset')
  @HttpCode(200)
  @Can(AccountPolicy, 'manage')
  reset(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: resetSchema }) body: z.infer<typeof resetSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.accounts.reset(user, id, body, device);
  }
}
