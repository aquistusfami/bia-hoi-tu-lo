import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { CurrentUser, Public, TokenService } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { AuthUser } from './auth-user.js';
import { CredentialsService, type LoginResult } from './credentials.service.js';

// A1: thiếu thông tin → 400, không tính lần sai, không ghi nhật ký.
const loginSchema = z.object({
  username: z.string().trim().min(1, 'Vui lòng nhập đủ tên đăng nhập và mật khẩu'),
  password: z.string().min(1, 'Vui lòng nhập đủ tên đăng nhập và mật khẩu'),
});
const pinLoginSchema = z.object({
  username: z.string().trim().min(1, 'Chọn nhân viên'),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN gồm 4–6 chữ số'), // BR-G02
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
    return this.respond(await this.credentials.login(body.username, body.password, device), 'password');
  }

  // UC-G01 A6: đổi người nhanh trên thiết bị dùng chung bằng PIN.
  @Public()
  @Post('login-pin')
  @HttpCode(200)
  async loginPin(@Body({ schema: pinLoginSchema }) body: z.infer<typeof pinLoginSchema>, @Headers('user-agent') device?: string) {
    return this.respond(await this.credentials.loginWithPin(body.username, body.pin, device), 'pin');
  }

  private async respond(result: LoginResult, method: 'password' | 'pin') {
    switch (result.outcome) {
      case 'SUCCESS': {
        const { accessToken, expiresIn } = await this.tokens.issue(String(result.user.id), { method });
        return { accessToken, expiresIn, user: result.user, idleLockMinutes: await this.credentials.idleLockMinutes() };
      }
      case 'INVALID_CREDENTIALS':
        throw new UnauthorizedException(method === 'pin' ? 'PIN không đúng' : 'Tên đăng nhập hoặc mật khẩu không đúng');
      case 'NO_PIN':
        throw new BadRequestException('Tài khoản chưa có PIN, đăng nhập bằng mật khẩu'); // A7
      case 'LOCKED':
        throw new ForbiddenException(`Tài khoản đang bị khóa tới ${result.lockedUntil.toISOString()}`);
      case 'DISABLED':
        throw new ForbiddenException('Tài khoản đã ngừng hoạt động, liên hệ quản lý');
    }
  }

  @Get('me')
  @Can.Anyone()
  async me(@CurrentUser() user: AuthUser) {
    return { ...user, idleLockMinutes: await this.credentials.idleLockMinutes() };
  }
}
