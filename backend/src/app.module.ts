import { randomBytes } from 'node:crypto';
import { Logger, Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ScheduleModule } from '@nestjs/schedule';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CommonModule } from './common/common.module.js';
import { DispatchModule } from './dispatch/dispatch.module.js';
import { PaymentModule } from './payment/payment.module.js';
import { ReservationModule } from './reservation/reservation.module.js';
import { SessionModule } from './session/session.module.js';
import { SessionMergeModule } from './session-merge/session-merge.module.js';
import { ShiftModule } from './shift/shift.module.js';

function jwtKey(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  // shortcut: khóa ngẫu nhiên mỗi lần khởi động, khởi động lại là phải đăng nhập lại; đặt JWT_SECRET khi chạy thật.
  new Logger('Auth').warn('Chưa đặt JWT_SECRET, dùng khóa ngẫu nhiên');
  return randomBytes(32).toString('base64');
}

@Module({
  imports: [
    // Thứ tự bắt buộc: xác thực trước, phân quyền sau. Mọi route mặc định cần đăng nhập
    // và phải khai báo quyền (@Can), nếu không sẽ bị từ chối (BR-G01).
    AuthenticationModule.forRoot({
      accessToken: { key: jwtKey(), ttl: '12h' },
      refreshToken: false,
    }),
    AuthorizationModule.forRoot(),
    ScheduleModule.forRoot(), // việc định kỳ: OverdueTransferJob (BR-E11)
    CommonModule,
    AuthModule,
    AuditModule,
    CatalogModule,
    ReservationModule,
    SessionModule,
    SessionMergeModule,
    DispatchModule,
    PaymentModule,
    ShiftModule,
  ],
})
export class AppModule { }
