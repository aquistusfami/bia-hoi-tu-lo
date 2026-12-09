import { Global, Module } from '@nestjs/common';
import { ClockService } from './clock.service.js';
import { DomainEventBus } from './domain-event.bus.js';
import { ParamService } from './param.service.js';
import { PrismaService } from './prisma.service.js';
import { RealtimeController } from './realtime.controller.js';
import { RealtimeGateway } from './realtime.gateway.js';

// Lớp dùng chung: Prisma client, giờ máy chủ, tham số P, bus sự kiện, WebSocket gateway. Module nào cũng dùng được.
@Global()
@Module({
  controllers: [RealtimeController],
  providers: [PrismaService, ClockService, ParamService, DomainEventBus, RealtimeGateway],
  exports: [PrismaService, ClockService, ParamService, DomainEventBus, RealtimeGateway],
})
export class CommonModule {}
