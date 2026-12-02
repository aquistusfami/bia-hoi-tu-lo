import type { Role } from '../generated/prisma/client.js';

// Người dùng đã đăng nhập, không kèm bản băm mật khẩu/PIN.
export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  role: Role;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
    refreshTokens: false;
  }
}
