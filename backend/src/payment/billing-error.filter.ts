import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { BillingError } from './billing-calculator.js';

// Dữ liệu dòng món không tính được (thiếu đơn vị bán, chai trả vượt, nhóm thuế chưa có thuế suất…):
// 422 kèm lý do thay vì 500.
@Catch(BillingError)
export class BillingErrorFilter implements ExceptionFilter {
  catch(e: BillingError, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(HttpStatus.UNPROCESSABLE_ENTITY)
      .json({
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'BILLING_ERROR',
        message: e.message,
      });
  }
}
