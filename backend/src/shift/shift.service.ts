import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ClockService } from '../common/clock.service.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';
import { TableService } from '../catalog/table.service.js';
import { SessionService } from '../session/session.service.js';
import { handedOverSessions } from './handover.service.js';
import { type AreaState, ShiftRepository } from './shift.repository.js';

// UC-F01 A1: chỉ phục vụ và quản ca nhận khu vực.
const takesAreas = (user: AuthUser) => user.role === 'PHUC_VU' || user.role === 'QUAN_CA';

@Injectable()
export class ShiftService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly shifts: ShiftRepository,
    private readonly sessions: SessionService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly tables: TableService,
  ) {}

  // Ca đang mở của người gọi (GET /shifts/current). Module khác dùng CurrentShift (common) để kiểm BR-F01.
  getCurrentShift(staffId: number) {
    return this.shifts.findOpenByStaff(staffId);
  }

  listAreas() {
    return this.areasWithHolders();
  }

  // Khu vực của catalog ghép với ca đang giữ khu vực đó.
  private async areasWithHolders(ids?: number[], tx?: DbTx): Promise<AreaState[]> {
    const areas = await this.tables.areas(ids, tx);
    const holders = await this.shifts.holdersByArea(ids, tx);
    return areas.map((a) => ({ ...a, holder: holders.get(a.id) ?? null }));
  }

  // UC-F01 bước 1–9.
  async receive(user: AuthUser, areaIds: number[], device?: string) {
    const existing = await this.shifts.findOpenByStaff(user.id);
    if (existing) return { shift: existing, created: false }; // A5

    const ids = [...new Set(areaIds)];
    if (ids.length && !takesAreas(user)) throw new BadRequestException('Vai trò này không nhận khu vực'); // A1

    // BR-F01: mỗi ca có một quản ca chịu trách nhiệm; quản ca tự chịu trách nhiệm ca mình (A2).
    const supervisorId = user.role === 'QUAN_CA' ? user.id : (await this.shifts.findOpenSupervisorShift())?.staffId;
    if (!supervisorId) throw new ConflictException('Chưa có quản ca nhận ca'); // A3

    try {
      const shift = await this.prisma.$transaction(async (tx) => {
        if ((await this.tables.lockAreas(ids, tx)) !== ids.length) throw new BadRequestException('Khu vực không tồn tại');

        const handoverIds: number[] = [];
        for (const area of await this.areasWithHolders(ids, tx)) {
          const h = area.holder;
          if (!h) continue;
          if (h.status === 'OPEN') throw new ConflictException(`Khu vực ${area.name} đang do ${h.staffName} phụ trách`); // A4
          if (h.intendedReceiverId && h.intendedReceiverId !== user.id)
            throw new ConflictException(`Khu vực ${area.name} đang chờ bàn giao cho người khác`);
          handoverIds.push(h.handoverId!);
        }
        // A4: nhận biên bản thì nhận đủ khu vực của nó, nếu không khu vực bỏ sót thành trống mà phiên vẫn ở người đã hết ca.
        const picked = new Set(handoverIds);
        const left = picked.size
          ? (await this.areasWithHolders(undefined, tx)).filter((a) => picked.has(a.holder?.handoverId ?? 0) && !ids.includes(a.id))
          : [];
        if (left.length) throw new BadRequestException(`Phải nhận đủ khu vực của biên bản bàn giao, còn thiếu: ${left.map((a) => a.name).join(', ')}`);

        const now = this.clock.now(); // BR-G10
        const shift = await this.shifts.create({ staffId: user.id, supervisorId, startedAt: now, areaIds: ids }, tx);
        // Bước 8, BR-F05: ghi ca nhận và thời điểm xác nhận vào biên bản chờ nhận.
        const uniqueHandovers = [...new Set(handoverIds)];
        if ((await this.shifts.confirmHandovers(uniqueHandovers, shift.id, now, tx)) !== uniqueHandovers.length)
          throw new ConflictException('Biên bản bàn giao vừa được người khác nhận');
        // Bước 9, BR-F02.
        const handovers = await Promise.all(uniqueHandovers.map((id) => this.shifts.findHandover(id, tx)));
        const handedOver = handovers.flatMap((h) => (h ? [handedOverSessions(h)] : []));
        const sessions = await this.sessions.transferAssignedStaff(ids, user.id, handedOver, tx);
        await this.audit.record(
          { action: 'SHIFT_RECEIVED', actorId: user.id, device, target: `shift:${shift.id}`, after: { areaIds: ids, handoverIds: uniqueHandovers, sessions } },
          tx,
        );
        return shift;
      });
      return { shift, created: true };
    } catch (e) {
      // Hai yêu cầu nhận ca cùng lúc của một người: chỉ mục duy nhất shift_open_staff_key cho một ca thắng (A5).
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const shift = await this.shifts.findOpenByStaff(user.id);
        if (shift) return { shift, created: false };
      }
      throw e;
    }
  }
}
