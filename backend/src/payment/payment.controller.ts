import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UseFilters,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth-user.js';
import { BillingErrorFilter } from './billing-error.filter.js';
import { CheckoutService } from './checkout.service.js';
import { DiscountService } from './discount.service.js';
import { InvoiceService } from './invoice.service.js';
import { PaymentPolicy } from './payment.policy.js';
import { PaymentService } from './payment.service.js';
import { WriteOffService } from './write-off.service.js';

const money = z.number().int('Số tiền là số nguyên đồng').positive('Số tiền phải lớn hơn 0');
const common = {
  invoiceVersion: z.number().int().min(0),
  requestKey: z.string().trim().min(8).max(100), // UUID do PaymentPage sinh (BR-E12)
};
const reference = z.string().trim().min(1).max(100);

// UC-E02 bước 3–6, A1.1, A2. Không nhận số thẻ, số tài khoản (BR-G08).
const recordSchema = z.discriminatedUnion('method', [
  z.object({ method: z.literal('CASH'), tendered: money, ...common }),
  z.object({ method: z.literal('CARD'), amount: money, reference, ...common }),
  z.object({
    method: z.literal('BANK_TRANSFER'),
    amount: money.optional(),
    reference: reference.optional(),
    ...common,
  }),
]);

const confirmSchema = z.object({ receivedAmount: money });

// UC-E03: các hóa đơn Mở client đang xem kèm phiên bản (BR-E12). mode: theo món (mặc định), chia đều, theo số tiền.
const invoiceRefs = z
  .array(z.object({ id: z.number().int().positive(), version: z.number().int().min(0) }))
  .min(1);
const splitSchema = z.object({
  mode: z.enum(['BY_ITEM', 'EQUAL', 'BY_AMOUNT']).optional(),
  invoices: invoiceRefs,
  parts: z
    .array(
      z.array(
        z.object({
          orderLineId: z.number().int().positive(),
          quantity: z.number().int().min(0),
        }),
      ),
    )
    .min(2, 'Tách thành ít nhất 2 hóa đơn')
    .max(20)
    .optional(),
  count: z.number().int().min(2, 'Chia thành ít nhất 2 hóa đơn').max(20).optional(),
  amounts: z
    .array(z.number().int('Số tiền là số nguyên đồng').positive('Số tiền phải lớn hơn 0'))
    .min(1)
    .max(19)
    .optional(),
});
const mergeSchema = z.object({ invoices: invoiceRefs });

// UC-E04, BR-E13: giảm giá hóa đơn Mở; vượt P05 kèm quản ca duyệt PIN (UC-G04) như màn thất thu.
const discountSchema = z.object({
  invoiceVersion: z.number().int().min(0),
  mode: z.enum(['PERCENT', 'AMOUNT']),
  value: z.number().positive('Nhập mức giảm lớn hơn 0'),
  reason: z.string().trim().min(1, 'Nhập lý do giảm giá').max(500),
  supervisorId: z.number().int().positive().optional(),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN gồm 4–6 chữ số').optional(),
});
const removeDiscountSchema = z.object({
  invoiceVersion: z.number().int().min(0),
  reason: z.string().trim().max(500).optional(),
});

// UC-F04 A3, BR-E16: quản ca duyệt bằng PIN (UC-G04, BR-G02); lý do bắt buộc (BR-G05).
const writeOffSchema = z.object({
  supervisorId: z.number().int().positive(),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN gồm 4–6 chữ số'),
  reason: z.string().trim().min(1, 'Nhập lý do, sự cố').max(500),
  expectedAmount: z.number().int().min(0), // lệch thì máy chủ trả số đúng để duyệt lại
});

const prebillPrintSchema = z.object({ lineVersion: z.number().int().min(0), amountDue: z.number().int().min(0), paid: z.number().int().min(0) });

const refundSchema = z.object({
  refundRef: z.string().trim().min(1, 'Nhập mã chuyển trả').max(128),
  reason: z.string().trim().min(1, 'Nhập lý do').max(500),
});

// Thanh toán (UC-E02) và tạm tính (UC-E01); mục 6.2 nhom-eh-phan-tich-thiet-ke.md. Kiểm quyền ở backend (BR-G01).
@Controller()
@UseFilters(BillingErrorFilter)
export class PaymentController {
  constructor(
    private readonly invoices: InvoiceService,
    private readonly payments: PaymentService,
    private readonly checkout: CheckoutService,
    private readonly writeOffs: WriteOffService,
    private readonly discounts: DiscountService,
  ) {}

  @Post('sessions/:sessionId/invoice')
  @HttpCode(200)
  @Can(PaymentPolicy, 'collect')
  openInvoice(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Headers('user-agent') device?: string,
  ) {
    return this.invoices.openForSession(user, sessionId, device);
  }

  // UC-E03 tách theo món, chia đều, theo số tiền (BR-E07). Quyền "Tách hóa đơn, thu tiền" (BR-G01).
  @Post('sessions/:sessionId/invoices/split')
  @HttpCode(200)
  @Can(PaymentPolicy, 'collect')
  split(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: splitSchema }) body: z.infer<typeof splitSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.invoices.split(user, sessionId, body, device);
  }

  // UC-E03 A4: gộp lại.
  @Post('sessions/:sessionId/invoices/merge')
  @HttpCode(200)
  @Can(PaymentPolicy, 'collect')
  merge(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: mergeSchema }) body: z.infer<typeof mergeSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.invoices.mergeSplit(user, sessionId, body.invoices, device);
  }

  // UC-F04 A3: số thất thu cho quản ca xem trước khi duyệt, kể cả khi chưa kiểm đồ (BR-E16).
  @Get('sessions/:sessionId/write-off')
  @Can(PaymentPolicy, 'writeOff')
  async writeOffAmount(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return { amount: (await this.invoices.prebill(sessionId, true)).remaining };
  }

  // UC-F04 A3 / UC-E02 A9: khách bỏ về, đóng phiên thất thu (BR-E16).
  @Post('sessions/:sessionId/write-off')
  @HttpCode(200)
  @Can(PaymentPolicy, 'writeOff')
  writeOff(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: writeOffSchema }) body: z.infer<typeof writeOffSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.writeOffs.writeOff(user, sessionId, body, device);
  }

  @Get('invoices/:id')
  @Can(PaymentPolicy, 'collect')
  getInvoice(@Param('id', ParseIntPipe) id: number) {
    return this.invoices.view(id);
  }

  // UC-E04: giảm giá hóa đơn Mở (BR-E13). Quyền "Giảm giá trong P05": thu ngân, quản ca (BR-G01).
  @Post('invoices/:id/discount')
  @HttpCode(200)
  @Can(PaymentPolicy, 'discount')
  discount(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: discountSchema }) body: z.infer<typeof discountSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.discounts.apply(user, id, body, device);
  }

  // UC-E04 A4: bỏ giảm giá của hóa đơn còn Mở.
  @Post('invoices/:id/discount/remove')
  @HttpCode(200)
  @Can(PaymentPolicy, 'discount')
  removeDiscount(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: removeDiscountSchema }) body: z.infer<typeof removeDiscountSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.discounts.remove(user, id, body, device);
  }

  // P05: mức thu ngân được tự áp, màn hình dùng để biết khi nào phải nhập PIN quản ca.
  @Get('discount-limit')
  @Can(PaymentPolicy, 'discount')
  discountLimit() {
    return this.discounts.limit();
  }

  @Post('invoices/:id/payments')
  @Can(PaymentPolicy, 'collect')
  record(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: recordSchema }) body: z.infer<typeof recordSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.payments.record(user, id, body, device);
  }

  // UC-E02 A1.1 (BR-E11): mã QR của chuyển khoản Chờ xác nhận, tài khoản theo P20.
  @Get('payments/:id/transfer-qr')
  @Can(PaymentPolicy, 'collect')
  transferQr(@Param('id', ParseIntPipe) id: number) {
    return this.payments.transferQr(id);
  }

  @Get('payments/excess')
  @Can(PaymentPolicy, 'manageExcess')
  pendingExcess() {
    return this.payments.pendingExcess();
  }

  @Post('payments/:id/refund-excess')
  @Can(PaymentPolicy, 'manageExcess')
  refundExcess(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: refundSchema }) body: z.infer<typeof refundSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.payments.refundExcess(user, id, body, device);
  }

  @Post('payments/:id/confirm')
  @HttpCode(200)
  @Can(PaymentPolicy, 'collect')
  confirm(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: confirmSchema }) body: z.infer<typeof confirmSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.payments.confirmTransfer(user, id, body.receivedAmount, device);
  }

  @Post('payments/:id/fail')
  @HttpCode(200)
  @Can(PaymentPolicy, 'collect')
  fail(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Headers('user-agent') device?: string,
  ) {
    return this.payments.markFailed(user, id, device);
  }

  // UC-E01, UC-E02 bước 1: phiên Đang phục vụ, Chờ thanh toán.
  @Get('checkout/sessions')
  @Can(PaymentPolicy, 'prebill')
  checkoutSessions() {
    return this.checkout.listSessions();
  }

  // P19 in trên phiếu; chỉ đọc, sửa tham số ở UC-G03.
  @Get('checkout/seller')
  @Can(PaymentPolicy, 'prebill')
  seller() {
    return this.checkout.seller();
  }

  // UC-E01 bước 1–3 (BR-E01).
  @Post('sessions/:sessionId/request-payment')
  @HttpCode(200)
  @Can(PaymentPolicy, 'prebill')
  requestPayment(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Headers('user-agent') device?: string,
  ) {
    return this.checkout.requestPayment(user, sessionId, device);
  }

  // UC-E01 bước 8–9, A9: chỉ tính, không ghi (BR-E05).
  @Post('sessions/:sessionId/prebill')
  @HttpCode(200)
  @Can(PaymentPolicy, 'prebill')
  prebill(@Param('sessionId', ParseIntPipe) sessionId: number) {
    return this.invoices.prebill(sessionId);
  }

  // UC-E01 bước 9 (BR-E05, BR-G05): gọi trước mỗi lần in tạm tính.
  @Post('sessions/:sessionId/prebill/prints')
  @Can(PaymentPolicy, 'prebill')
  recordPrebillPrint(
    @CurrentUser() user: AuthUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body({ schema: prebillPrintSchema }) body: z.infer<typeof prebillPrintSchema>,
    @Headers('user-agent') device?: string,
  ) {
    return this.checkout.recordPrebillPrint(user, sessionId, body, device);
  }
}
