import type { AuthUser } from '../auth/auth-user.js';
import type { AreaState } from './shift.repository.js';
import { ShiftService } from './shift.service.js';

// Kiểm thử theo các luồng của UC-F01 (docs/dac-ta/nhom-fg.md).
describe('ShiftService.receive (UC-F01)', () => {
  const now = new Date('2026-12-08T08:00:00Z');
  const waiter: AuthUser = { id: 2, username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
  const manager: AuthUser = { id: 1, username: 'quanca01', fullName: 'Quản ca 01', role: 'QUAN_CA' };
  let areas: AreaState[];
  let repo: Record<string, ReturnType<typeof vi.fn>>;
  let tables: Record<string, ReturnType<typeof vi.fn>>;
  let sessions: { transferAssignedStaff: ReturnType<typeof vi.fn> };
  let audit: { record: ReturnType<typeof vi.fn> };
  let service: ShiftService;

  beforeEach(() => {
    areas = [
      { id: 1, name: 'Tầng 1', holder: null },
      { id: 2, name: 'Sân vườn', holder: { status: 'HANDED_OVER', staffName: 'Phục vụ 02', handoverId: 7, intendedReceiverId: null } },
      { id: 3, name: 'Tầng 2', holder: { status: 'OPEN', staffName: 'Phục vụ 03', handoverId: null, intendedReceiverId: null } },
    ];
    repo = {
      findOpenByStaff: vi.fn(async () => null),
      findOpenSupervisorShift: vi.fn(async () => ({ id: 10, staffId: manager.id })),
      holdersByArea: vi.fn(async () => new Map(areas.filter((a) => a.holder).map((a) => [a.id, a.holder!]))),
      create: vi.fn(async (d: { staffId: number; supervisorId: number }) => ({ id: 11, ...d })),
      findHandover: vi.fn(async () => ({ snapshot: { sessions: [{ id: 21 }, { id: 22 }] }, fromShift: { staffId: 5 } })),
      confirmHandovers: vi.fn(async (ids: number[]) => ids.length),
    };
    tables = {
      lockAreas: vi.fn(async (ids: number[]) => areas.filter((a) => ids.includes(a.id)).length),
      areas: vi.fn(async (ids?: number[]) => (ids ? areas.filter((a) => ids.includes(a.id)) : areas).map(({ id, name }) => ({ id, name }))),
    };
    sessions = { transferAssignedStaff: vi.fn(async () => 3) };
    audit = { record: vi.fn() };
    const prisma = { $transaction: (fn: (tx: object) => unknown) => fn({}) };
    service = new ShiftService(prisma as never, repo as never, sessions as never, { now: () => now } as never, audit as never, tables as never);
  });

  it('luồng chính: tạo ca Mở, nhận biên bản chờ, chuyển phụ trách phiên, ghi nhật ký (BR-F01, F02, F05)', async () => {
    const r = await service.receive(waiter, [1, 2, 2]);
    expect(r.created).toBe(true);
    expect(repo.create).toHaveBeenCalledWith({ staffId: 2, supervisorId: 1, startedAt: now, areaIds: [1, 2] }, {});
    expect(repo.confirmHandovers).toHaveBeenCalledWith([7], 11, now, {});
    expect(sessions.transferAssignedStaff).toHaveBeenCalledWith([1, 2], 2, [{ staffId: 5, sessionIds: [21, 22] }], {});
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'SHIFT_RECEIVED', actorId: 2 }), {});
  });

  it('A1: bếp không nhận khu vực', async () => {
    const cook: AuthUser = { ...waiter, id: 4, role: 'BEP' };
    await expect(service.receive(cook, [1])).rejects.toThrow('không nhận khu vực');
    expect((await service.receive(cook, [])).created).toBe(true);
  });

  it('A2: quản ca tự chịu trách nhiệm ca mình', async () => {
    repo.findOpenSupervisorShift.mockResolvedValue(null);
    await service.receive(manager, [1]);
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ staffId: 1, supervisorId: 1 }), {});
  });

  it('A3: chưa có quản ca nhận ca thì không tạo ca', async () => {
    repo.findOpenSupervisorShift.mockResolvedValue(null);
    await expect(service.receive(waiter, [1])).rejects.toThrow('Chưa có quản ca nhận ca');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('A4: khu vực đang có người phụ trách thì chặn, báo tên', async () => {
    await expect(service.receive(waiter, [1, 3])).rejects.toThrow('Tầng 2 đang do Phục vụ 03 phụ trách');
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('biên bản chờ bàn giao cho người khác thì chặn', async () => {
    areas[1].holder!.intendedReceiverId = 99;
    await expect(service.receive(waiter, [2])).rejects.toThrow('chờ bàn giao cho người khác');
  });

  it('A4: nhận biên bản thì phải nhận đủ khu vực của biên bản', async () => {
    areas[0].holder = { status: 'HANDED_OVER', staffName: 'Phục vụ 02', handoverId: 7, intendedReceiverId: null };
    await expect(service.receive(waiter, [2])).rejects.toThrow('còn thiếu: Tầng 1');
    expect(repo.create).not.toHaveBeenCalled();
    await service.receive(waiter, [1, 2]);
    expect(repo.confirmHandovers).toHaveBeenCalledWith([7], 11, now, {});
  });

  it('A5: đã có ca mở thì trả ca đó, không tạo mới', async () => {
    repo.findOpenByStaff.mockResolvedValue({ id: 5 });
    expect(await service.receive(waiter, [1])).toEqual({ shift: { id: 5 }, created: false });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('khu vực không tồn tại thì báo lỗi', async () => {
    await expect(service.receive(waiter, [1, 42])).rejects.toThrow('Khu vực không tồn tại');
  });
});
