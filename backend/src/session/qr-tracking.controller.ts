import { Controller, Get, Header, Param } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { SessionService } from './session.service.js';

@Controller('qr')
export class QrTrackingController {
  constructor(private readonly sessions: SessionService) {}

  @Public()
  @Get(':token')
  @Header('Cache-Control', 'no-store')
  getTracking(@Param('token') token: string) {
    return this.sessions.getQrTracking(token);
  }
}
