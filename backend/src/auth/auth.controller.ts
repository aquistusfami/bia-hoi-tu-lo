import { Body, Controller, ForbiddenException, Get, Headers, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { CurrentUser, Public, TokenService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from './auth-user.js';
import { CredentialsService } from './credentials.service.js';

// A1: thiếu thông tin → 400, không tính lần sai, không ghi nhật ký.
const loginSchema = z.object({
  username: z.string().trim().min(1, 'Vui lòng nhập đủ tên đăng nhập và mật khẩu'),
  password: z.string().min(1, 'Vui lòng nhập đủ tên đăng nhập và mật khẩu'),
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body({ schema: loginSchema }) body: z.infer<typeof loginSchema>, @Headers('user-agent') device?: string) {
    const result = await this.credentials.login(body.username, body.password, device);
    switch (result.outcome) {
      case 'SUCCESS': {
        const { accessToken, expiresIn } = await this.tokens.issue(String(result.user.id), { method: 'password' });
        return { accessToken, expiresIn, user: result.user };
      }
      case 'INVALID_CREDENTIALS':
        throw new UnauthorizedException('Tên đăng nhập hoặc mật khẩu không đúng');
      case 'LOCKED':
        throw new ForbiddenException(`Tài khoản đang bị khóa tới ${result.lockedUntil.toISOString()}`);
      case 'DISABLED':
        throw new ForbiddenException('Tài khoản đã ngừng hoạt động, liên hệ quản lý');
    }
  }

  @Get('me')
  @Can.Anyone()
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
