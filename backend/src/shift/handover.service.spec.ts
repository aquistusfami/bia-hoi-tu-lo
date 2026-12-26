import type { AuthUser } from '../auth/auth-user.js';
import { HandoverService } from './handover.service.js';

// Kiểm thử theo các luồng UC-F02 (docs/dac-ta/nhom-fg.md, thiết kế nhom-fg-phan-tich-thiet-ke.md mục 4).
describe('HandoverService (UC-F02)', () => {
  const now = new Date('2026-12-09T22:00:00Z');
  const waiter: AuthUser = { id: 1, username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
  const receiver: AuthUser = { id: 2, username: 'phucvu02', fullName: 'Phục vụ 02', role: 'PHUC_VU' };
  const manager: AuthUser = { id: 6, username: 'quanca01', fullName: 'Quản ca 01', role: 'QUAN_CA' };
  const work = [{ id: 1, status: 'SERVING', tables: ['A01'], lines: [], pendingCancelRequests: 0 }];
  let openWork: typeof work;
  let repo: Record<string, ReturnType<typeof vi.fn>>;
  let accounts: Record<string, ReturnType<typeof vi.fn>>;
  let sessions: Record<string, ReturnType<typeof vi.fn>>;
  let tx: object;
  let service: HandoverService;

  beforeEach(() => {
    openWork = work;
    tx = { marker: 'tx' };
    repo = {
      findOpenByStaff: vi.fn(async (id: number) => ({ id: 10 + id, staffId: id, areas: [{ areaId: 1 }] })),
      lockOpenByStaff: vi.fn(async (id: number) => ({ id: 10 + id, staffId: id, areas: [{ areaId: 1 }] })),
      createHandover: vi.fn(async () => ({ id: 5 })),
      markHandedOver: vi.fn(),
      findHandover: vi.fn(async () => ({ id: 5, intendedReceiverId: 2, confirmedAt: null, toShiftId: null, snapshot: { sessions: work }, fromShift: { staffId: 1, areas: [{ areaId: 1 }] } })),
      confirmHandovers: vi.fn(async () => 1),
      attachAreas: vi.fn(),
      lockShift: vi.fn(async () => ({ id: 11, staffId: 1, status: 'HANDED_OVER', handoverFrom: { id: 5, confirmedAt: null } })),
      approveHandover: vi.fn(),
      reopen: vi.fn(),
      close: vi.fn(),
    };
    accounts = {
      isReceiver: vi.fn(async (id: number) => id === 2),
      listReceivers: vi.fn(async () => [{ id: 2, fullName: 'Phục vụ 02', role: 'PHUC_VU' }]),
    };
    sessions = { getOpenWorkForStaff: vi.fn(async () => openWork), transferAssignedStaff: vi.fn(async () => 1) };
    const invoices = { getUnsettledForSessions: vi.fn(async () => ({ unpaidInvoices: [], pendingExcess: [] })) };
    const prisma = { $transaction: (fn: (client: object) => unknown) => fn(tx) };
    service = new HandoverService(
      prisma as never, repo as never, accounts as never, sessions as never, invoices as never, { now: () => now } as never, { record: vi.fn() } as never,
    );
  });

  it('BR-G01: không trả kết quả duyệt ca của người khác', async () => {
    repo.findOwnClosure = vi.fn().mockResolvedValue(null);
    await expect(service.closure(waiter, 12)).rejects.toThrow('Không tìm thấy ca');
    expect(repo.findOwnClosure).toHaveBeenCalledWith(12, waiter.id);
  });

  it('còn việc dở thì bắt chọn người nhận (BR-F04); gửi lại với hash cũ bị 409', async () => {
    const { previewHash } = await service.preview(waiter);
    await expect(service.submit(waiter, { expectedPreviewHash: previewHash })).rejects.toThrow('BR-F04');
    await expect(service.submit(waiter, { expectedPreviewHash: 'cu', intendedReceiverId: 2 })).rejects.toThrow('Việc dở đã thay đổi');
    expect(await service.submit(waiter, { expectedPreviewHash: previewHash, intendedReceiverId: 2 })).toEqual({ shiftId: 11, handoverId: 5 });
    expect(accounts.isReceiver).toHaveBeenCalledWith(2, waiter.id, tx);
    expect(repo.markHandedOver).toHaveBeenCalledWith(11, now, tx);
  });

  it('người nhận không phải phục vụ/quản ca đang hoạt động thì 400 (UC-F01 A1)', async () => {
    const { previewHash } = await service.preview(waiter);
    await expect(service.submit(waiter, { expectedPreviewHash: previewHash, intendedReceiverId: 4 })).rejects.toThrow('Người nhận phải là');
    expect(accounts.isReceiver).toHaveBeenCalledWith(4, waiter.id, tx);
    expect(repo.createHandover).not.toHaveBeenCalled();
  });

  it('danh sách người nhận bàn giao gọi qua AccountService', async () => {
    expect(await service.listReceivers(waiter)).toEqual([{ id: 2, fullName: 'Phục vụ 02', role: 'PHUC_VU' }]);
    expect(accounts.listReceivers).toHaveBeenCalledWith(waiter.id);
  });

  it('A1: không còn việc dở thì không lập biên bản', async () => {
    openWork = [];
    const { previewHash, needsReceiver } = await service.preview(waiter);
    expect(needsReceiver).toBe(false);
    expect(await service.submit(waiter, { expectedPreviewHash: previewHash })).toEqual({ shiftId: 11, handoverId: null });
    expect(repo.createHandover).not.toHaveBeenCalled();
  });

  it('A8: người nhận dự kiến nhận, phiên chuyển phụ trách (BR-F02); người khác bị chặn, quản ca nhận thay được (A4)', async () => {
    await expect(service.confirm(waiter, 5, false)).rejects.toThrow('không giao cho bạn');
    await service.confirm(receiver, 5, false);
    expect(repo.attachAreas).toHaveBeenCalledWith(12, [1], now, tx);
    expect(sessions.transferAssignedStaff).toHaveBeenCalledWith([1], 2, [{ staffId: 1, sessionIds: [1] }], tx);
    await expect(service.confirm(manager, 5, true)).resolves.toEqual({ handoverId: 5, toShiftId: 16 });
  });

  it('quản ca chỉ duyệt khi biên bản đã có người nhận; duyệt thì ca Đã đóng (BR-F09)', async () => {
    await expect(service.approve(manager, 11)).rejects.toThrow('chưa có người nhận');
    repo.lockShift.mockResolvedValue({ id: 11, staffId: 1, status: 'HANDED_OVER', handoverFrom: { id: 5, confirmedAt: now } });
    expect(await service.approve(manager, 11)).toEqual({ shiftId: 11, status: 'CLOSED' });
    expect(repo.approveHandover).toHaveBeenCalledWith(5, 6, tx);
  });

  it('UC-F03 A5: từ chối chốt ca thì ca về Mở; thu ngân đã nhận ca mới thì 409', async () => {
    repo.lockShift.mockResolvedValue({ id: 11, staffId: 5, status: 'HANDED_OVER', cashClosing: { shiftId: 11 } });
    repo.lockOpenByStaff.mockResolvedValueOnce({ id: 20, staffId: 5, areas: [] });
    await expect(service.reject(manager, 11, 'đếm lại')).rejects.toThrow('đã nhận ca mới');
    expect(repo.reopen).not.toHaveBeenCalled();
    repo.lockOpenByStaff.mockResolvedValueOnce(null);
    expect(await service.reject(manager, 11, 'đếm lại')).toEqual({ shiftId: 11, status: 'OPEN' });
    expect(repo.reopen).toHaveBeenCalledWith(11, tx);
  });
});
