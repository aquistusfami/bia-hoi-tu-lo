import { Global, Module } from '@nestjs/common';
import { ClockService } from './clock.service.js';
import { ParamService } from './param.service.js';
import { PrismaService } from './prisma.service.js';

// Lớp dùng chung: Prisma client, giờ máy chủ, tham số P. Module nào cũng dùng được.
@Global()
@Module({
  providers: [PrismaService, ClockService, ParamService],
  exports: [PrismaService, ClockService, ParamService],
})
export class CommonModule {}
