import { Body, Controller, Get, Headers, Param, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { ParamAdminService } from './param-admin.service.js';
import { ParamPolicy } from './param.policy.js';

const updateSchema = z.object({
  value: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean()])),
  reason: z.string().trim().min(1, 'Nhập lý do').max(500),
});

// UC-G03 Quản lý tham số P.
@Controller('params')
export class ParamController {
  constructor(private readonly params: ParamAdminService) {}

  @Get()
  @Can(ParamPolicy, 'manage')
  list() {
    return this.params.list();
  }

  @Put(':code')
  @Can(ParamPolicy, 'manage')
  update(
    @CurrentUser() user: AuthUser,
    @Param('code') code: string,
    @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.params.update(user, code, body.value, body.reason, device);
  }
}
