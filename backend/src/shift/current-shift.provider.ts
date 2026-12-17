import { ForbiddenException, Injectable } from '@nestjs/common';
import { CurrentShift, type OpenShift } from '../common/current-shift.js';
import type { DbTx } from '../common/prisma.service.js';
import { ShiftRepository } from './shift.repository.js';

// Chỉ phụ thuộc ShiftRepository, không qua ShiftService, để module khác gọi được mà không tạo vòng.
@Injectable()
export class CurrentShiftProvider extends CurrentShift {
  constructor(private readonly shifts: ShiftRepository) {
    super();
  }

  async require(staffId: number, tx?: DbTx): Promise<OpenShift> {
    const shift = await this.findOpen(staffId, tx);
    if (!shift) throw new ForbiddenException('Bạn chưa nhận ca'); // BR-F01
    return shift;
  }

  async isOpen(shiftId: number, tx?: DbTx): Promise<boolean> {
    return (await this.shifts.statusOf(shiftId, tx)) === 'OPEN';
  }

  async findOpen(staffId: number, tx?: DbTx): Promise<OpenShift | null> {
    const shift = await this.shifts.findOpenByStaff(staffId, tx);
    if (!shift) return null;
    const { id, supervisorId, areas } = shift;
    return { id, staffId: shift.staffId, supervisorId, areaIds: areas.map((a) => a.areaId) };
  }
}
