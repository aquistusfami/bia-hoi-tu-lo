import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AccountRepository } from './account.repository.js';
import { AuthController } from './auth.controller.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { AccountPolicy } from './role.policy.js';

// Tài khoản & phân quyền (UC-G01, G02, G04).
@Module({
  imports: [AuditModule],
  controllers: [AuthController],
  providers: [AccountRepository, CredentialsService, JwtAuth, AccountPolicy],
})
export class AuthModule {}
