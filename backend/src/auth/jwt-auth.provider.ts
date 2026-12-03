import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider } from '@nestjs/authentication';
import { AccountRepository } from './account.repository.js';
import type { AuthUser } from './auth-user.js';

// Đọc Bearer token ở mọi request; vai trò lấy từ CSDL, không tin claim trong token.
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly accounts: AccountRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this, { order: 1 });
  }

  validate({ sub }: { sub?: string }) {
    return sub ? this.accounts.findActiveUser(Number(sub)) : null;
  }
}
