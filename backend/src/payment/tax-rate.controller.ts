import { Body, Controller, Get, Headers, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { PaymentPolicy } from './payment.policy.js';
import { TaxRateService } from './tax-rate.service.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày dạng YYYY-MM-DD');

// UC-H01 bước 2–3: lỗi từng ô trả 400 (A1); các kiểm tra theo bảng hiệu lực ở tax-schedule.ts.
const newRateSchema = z.object({
  taxGroupId: z.number().int().positive(),
  rate: z
    .number()
    .min(0, 'Thuế suất phải trong khoảng 0–100%')
    .max(100, 'Thuế suất phải trong khoảng 0–100%'),
  validFrom: isoDate,
  validTo: isoDate.nullable().default(null),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do').max(500),
});

const createGroup = newRateSchema.pick({ rate: true, reason: true }).extend({
  name: z.string().trim().min(1).max(100),
  forAlcohol: z.boolean(),
});
const revise = newRateSchema.pick({ taxGroupId: true, reason: true }).extend({
  id: z.number().int().positive(),
  replacement: newRateSchema.pick({ rate: true, validFrom: true, validTo: true }).nullable(),
});

// Thuế suất theo nhóm món (UC-H01). Chỉ quản ca (BR-H13, BR-G09).
@Controller('tax-rates')
export class TaxRateController {
  constructor(private readonly taxRates: TaxRateService) {}

  @Post('groups')
  @Can(PaymentPolicy, 'manageTax')
  createGroup(@CurrentUser() user: AuthUser, @Body({ schema: createGroup }) input: z.infer<typeof createGroup>, @Headers('user-agent') device?: string) {
    return this.taxRates.createGroup(user, input, device);
  }

  @Post('revise')
  @Can(PaymentPolicy, 'manageTax')
  revise(@CurrentUser() user: AuthUser, @Body({ schema: revise }) input: z.infer<typeof revise>, @Headers('user-agent') device?: string) {
    return this.taxRates.revise(user, input, device);
  }

  @Get()
  @Can(PaymentPolicy, 'manageTax')
  list() {
    return this.taxRates.list();
  }

  @Post()
  @Can(PaymentPolicy, 'manageTax')
  add(
    @CurrentUser() user: AuthUser,
    @Body({ schema: newRateSchema }) body: z.infer<typeof newRateSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.taxRates.add(user, body, device);
  }
}
