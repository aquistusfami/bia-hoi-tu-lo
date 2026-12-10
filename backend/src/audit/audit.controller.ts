import { Controller, Get, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { AuditPolicy } from './audit.policy.js';
import { AuditService } from './audit.service.js';

const querySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  staffId: z.coerce.number().int().positive().optional(),
  action: z.string().trim().min(1).optional(),
  target: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().positive().default(1),
});

// UC-G05 Xem nhật ký thao tác. Không có route sửa/xóa (BR-G05).
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @Can(AuditPolicy, 'view')
  search(@Query({ schema: querySchema }) q: z.infer<typeof querySchema>) {
    return this.audit.search(q);
  }

  @Get('actions')
  @Can(AuditPolicy, 'view')
  actions() {
    return this.audit.actions();
  }
}
