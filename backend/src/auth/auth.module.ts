import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AccountController } from './account.controller.js';
import { AccountRepository } from './account.repository.js';
import { AccountService } from './account.service.js';
import { AuthController } from './auth.controller.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { AccountPolicy } from './role.policy.js';

// Tài khoản & phân quyền (UC-G01, G02, G04).
@Module({
  imports: [AuditModule],
  controllers: [AuthController, AccountController],
  providers: [AccountRepository, CredentialsService, AccountService, JwtAuth, AccountPolicy],
  exports: [CredentialsService, AccountService], // UC-G04: kiểm PIN quản ca; UC-F02: người nhận bàn giao
})
export class AuthModule {}
