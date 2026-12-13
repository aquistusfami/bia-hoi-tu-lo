import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { type DbTx, PrismaService } from '../common/prisma.service.js';

// Ca đang giữ khu vực: ca Mở, hoặc ca Đã bàn giao mà biên bản chưa ai nhận (UC-F01 bước 3).
const holdingShift: Prisma.ShiftWhereInput = {
  OR: [{ status: 'OPEN' }, { status: 'HANDED_OVER', handoverFrom: { is: { confirmedAt: null } } }],
};

export interface AreaHolder {
  status: 'OPEN' | 'HANDED_OVER';
  staffName: string;
  handoverId: number | null;
  intendedReceiverId: number | null;
}

export interface AreaState {
  id: number;
  name: string;
  holder: AreaHolder | null;
}

// Chỉ repository này đọc/ghi bảng shift, shift_area, handover.
@Injectable()
export class ShiftRepository {
  constructor(private readonly prisma: PrismaService) {}

  cashClosingPeriod(id: number) {
    return this.prisma.shift.findFirst({
      where: { id, cashClosing: { isNot: null } },
      select: { startedAt: true, endedAt: true },
    });
  }

  findOpenByStaff(staffId: number, db: DbTx = this.prisma) {
    return db.shift.findFirst({ where: { staffId, status: 'OPEN' }, include: { areas: true } });
  }

  // UC-F01 A2: ca của quản ca có supervisor là chính mình; lấy ca nhận sớm nhất.
  findOpenSupervisorShift() {
    return this.prisma.shift.findFirst({
      where: { status: 'OPEN', supervisorId: { equals: this.prisma.shift.fields.staffId } },
      orderBy: { startedAt: 'asc' },
    });
  }

  // shortcut: đọc tên khu vực (catalog) và tên nhân viên (auth) qua quan hệ, chỉ đọc; chuyển sang CatalogService khi module catalog có.
  async listAreas(areaIds?: number[], db: DbTx = this.prisma): Promise<AreaState[]> {
    const areas = await db.area.findMany({
      where: areaIds ? { id: { in: areaIds } } : undefined,
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        shifts: {
          where: { shift: holdingShift },
          select: {
            shift: {
              select: {
                status: true,
                staff: { select: { fullName: true } },
                handoverFrom: { select: { id: true, intendedReceiverId: true } },
              },
            },
          },
        },
      },
    });
    return areas.map(({ id, name, shifts: [held] }) => ({
      id,
      name,
      holder: held
        ? {
            status: held.shift.status as AreaHolder['status'],
            staffName: held.shift.staff.fullName,
            handoverId: held.shift.handoverFrom?.id ?? null,
            intendedReceiverId: held.shift.handoverFrom?.intendedReceiverId ?? null,
          }
        : null,
    }));
  }

  // Khóa các khu vực theo id tăng dần để hai người không nhận cùng khu vực một lúc. Trả số khu vực tồn tại.
  async lockAreas(areaIds: number[], tx: DbTx): Promise<number> {
    if (!areaIds.length) return 0;
    const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM area WHERE id IN (${Prisma.join(areaIds)}) ORDER BY id FOR UPDATE`;
    return rows.length;
  }

  create(data: { staffId: number; supervisorId: number; startedAt: Date; areaIds: number[] }, tx: DbTx) {
    return tx.shift.create({
      data: {
        staffId: data.staffId,
        supervisorId: data.supervisorId,
        startedAt: data.startedAt,
        areas: { create: data.areaIds.map((areaId) => ({ areaId, assignedAt: data.startedAt })) },
      },
      include: { areas: true },
    });
  }

  // BR-F05, UC-F02 4.1: chỉ một người nhận thắng; trả số biên bản ghi được.
  async confirmHandovers(handoverIds: number[], toShiftId: number, confirmedAt: Date, tx: DbTx): Promise<number> {
    if (!handoverIds.length) return 0;
    const { count } = await tx.handover.updateMany({
      where: { id: { in: handoverIds }, confirmedAt: null },
      data: { toShiftId, confirmedAt },
    });
    return count;
  }

  // UC-F02: khóa hàng ca theo thứ tự shift → handover để tránh deadlock (thiết kế 3.3).
  async lockShift(shiftId: number, tx: DbTx) {
    await tx.$queryRaw`SELECT id FROM shift WHERE id = ${shiftId} FOR UPDATE`;
    return tx.shift.findUnique({ where: { id: shiftId }, include: { areas: true, handoverFrom: true, cashClosing: true } });
  }

  async lockOpenByStaff(staffId: number, tx: DbTx) {
    const shift = await this.findOpenByStaff(staffId, tx);
    return shift && this.lockShift(shift.id, tx);
  }

  markHandedOver(shiftId: number, endedAt: Date, tx: DbTx) {
    return tx.shift.update({ where: { id: shiftId }, data: { status: 'HANDED_OVER', endedAt } });
  }

  close(shiftId: number, tx: DbTx) {
    return tx.shift.update({ where: { id: shiftId }, data: { status: 'CLOSED' } });
  }

  createHandover(
    data: { fromShiftId: number; intendedReceiverId: number; createdAt: Date; note?: string; snapshot: Prisma.InputJsonValue },
    tx: DbTx,
  ) {
    return tx.handover.create({ data });
  }

  findHandover(id: number, db: DbTx = this.prisma) {
    return db.handover.findUnique({ where: { id }, include: { fromShift: { include: { areas: true } } } });
  }

  approveHandover(id: number, approvedById: number, tx: DbTx) {
    return tx.handover.update({ where: { id }, data: { approvedById } });
  }

  addAddendum(data: { handoverId: number; authorId: number; content: string; createdAt: Date }, tx: DbTx) {
    return tx.handoverAddendum.create({ data });
  }

  // A8, A4: ca nhận thêm khu vực của biên bản (bỏ qua khu vực đã có).
  async attachAreas(shiftId: number, areaIds: number[], assignedAt: Date, tx: DbTx) {
    await tx.shiftArea.createMany({ data: areaIds.map((areaId) => ({ shiftId, areaId, assignedAt })), skipDuplicates: true });
  }

  // Biên bản kèm người lập, người nhận dự kiến, phần bổ sung (màn hình quản ca và người nhận).
  private readonly handoverView = {
    fromShift: { select: { id: true, status: true, endedAt: true, staff: { select: { id: true, fullName: true } } } },
    intendedReceiver: { select: { id: true, fullName: true } },
    addenda: { orderBy: { id: 'asc' }, select: { content: true, createdAt: true, author: { select: { fullName: true } } } },
  } satisfies Prisma.HandoverInclude;

  // Quản ca: các ca Đã bàn giao chờ duyệt kết thúc (UC-F02 bước 17), kể cả ca không có biên bản (A1).
  listHandedOver() {
    return this.prisma.shift.findMany({
      where: { status: 'HANDED_OVER' },
      orderBy: { endedAt: 'asc' },
      select: {
        id: true,
        endedAt: true,
        staff: { select: { id: true, fullName: true, role: true } },
        handoverFrom: { include: this.handoverView },
        cashClosing: true,
      },
    });
  }

  // Biên bản chờ người này nhận (A8), quản ca thấy mọi biên bản chờ nhận (A4).
  listPendingHandovers(receiverId?: number) {
    return this.prisma.handover.findMany({
      where: { confirmedAt: null, ...(receiverId ? { intendedReceiverId: receiverId } : {}) },
      orderBy: { id: 'asc' },
      include: this.handoverView,
    });
  }

  // shortcut: đọc bảng account qua Prisma, chỉ đọc; chuyển sang AccountService khi module auth export.
  listReceivers(exceptId: number) {
    return this.prisma.account.findMany({
      where: receiverWhere(exceptId),
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, role: true },
    });
  }

  // UC-F03 bước 6: lưu bản chốt ca; gửi lại sau khi bị từ chối (A5) thì ghi đè số đếm lại, lần trước còn trong nhật ký.
  saveCashClosing(data: { shiftId: number; countedCash: number; explanation: string | null; createdAt: Date }, tx: DbTx) {
    const { shiftId, ...rest } = data;
    return tx.cashClosing.upsert({ where: { shiftId }, create: data, update: { ...rest, confirmedById: null } });
  }

  confirmCashClosing(shiftId: number, confirmedById: number, tx: DbTx) {
    return tx.cashClosing.update({ where: { shiftId }, data: { confirmedById } });
  }

  // UC-F03 A5: quản ca từ chối thì ca thu ngân về Mở để đếm lại.
  reopen(shiftId: number, tx: DbTx) {
    return tx.shift.update({ where: { id: shiftId }, data: { status: 'OPEN', endedAt: null } });
  }

  async isReceiver(id: number, exceptId: number, tx: DbTx): Promise<boolean> {
    return (await tx.account.count({ where: { AND: [receiverWhere(exceptId), { id }] } })) > 0;
  }
}

// Người nhận bàn giao được: tài khoản hoạt động, phục vụ hoặc quản ca, khác người gửi (UC-F01 A1).
const receiverWhere = (exceptId: number): Prisma.AccountWhereInput =>
  ({ status: 'ACTIVE', role: { in: ['PHUC_VU', 'QUAN_CA'] }, id: { not: exceptId } });
