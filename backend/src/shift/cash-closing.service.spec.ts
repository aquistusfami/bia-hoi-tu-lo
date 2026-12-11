import type { AuthUser } from '../auth/auth-user.js';
import { CashClosingService } from './cash-closing.service.js';

// Kiểm thử UC-F03 (docs/dac-ta/nhom-fg.md): chênh lệch = thực đếm − sổ sách (BR-F06), vượt P09 phải giải trình (BR-F07).
describe('CashClosingService (UC-F03)', () => {
  const now = new Date('2026-12-09T23:00:00Z');
  const cashier: AuthUser = { id: 5, username: 'thungan01', fullName: 'Thu ngân 01', role: 'THU_NGAN' };
  let repo: Record<string, ReturnType<typeof vi.fn>>;
  let audit: { record: ReturnType<typeof vi.fn> };
  let service: CashClosingService;

  beforeEach(() => {
    repo = {
      lockOpenByStaff: vi.fn(async () => ({ id: 20, status: 'OPEN' })),
      saveCashClosing: vi.fn(),
      markHandedOver: vi.fn(),
    };
    audit = { record: vi.fn() };
    const payments = { getShiftLedger: vi.fn(async () => ({ byMethod: { CASH: 1_000_000, BANK_TRANSFER: 500_000, CARD: 0 }, pendingTransfers: [], excess: [], discounts: [] })) };
    const prisma = { $transaction: (fn: (tx: object) => unknown) => fn({}) };
    service = new CashClosingService(prisma as never, repo as never, payments as never, { get: async () => ({ amount: 50_000 }) } as never, { now: () => now } as never, audit as never);
  });

  it('chênh lệch trong P09 vẫn ghi nhận (A1), ca sang Đã bàn giao', async () => {
    expect(await service.submit(cashier, 1_020_000, undefined)).toMatchObject({ cashLedger: 1_000_000, difference: 20_000, overThreshold: false });
    expect(repo.saveCashClosing).toHaveBeenCalledWith({ shiftId: 20, countedCash: 1_020_000, explanation: null, createdAt: now }, {});
    expect(repo.markHandedOver).toHaveBeenCalledWith(20, now, {});
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'CASH_CLOSING_SUBMITTED', after: expect.objectContaining({ difference: 20_000 }) }), {});
  });

  it('vượt P09 thì bắt giải trình (A2)', async () => {
    await expect(service.submit(cashier, 900_000, undefined)).rejects.toThrow('giải trình');
    expect(await service.submit(cashier, 900_000, 'thối nhầm')).toMatchObject({ difference: -100_000, overThreshold: true });
  });

  it('chỉ thu ngân chốt ca', async () => {
    await expect(service.submit({ ...cashier, role: 'PHUC_VU' }, 0, undefined)).rejects.toThrow('Chỉ thu ngân');
  });
});
