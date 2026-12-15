import { PasswordHasher } from '@nestjs/authentication';
import type { Account } from '../generated/prisma/client.js';
import { CredentialsService } from './credentials.service.js';

// Kiểm thử theo các luồng của UC-G01 (docs/04, mục 6.4).
describe('CredentialsService (UC-G01)', () => {
  const hasher = new PasswordHasher({ logN: 10 });
  let now: Date;
  let account: Account;
  let audit: { record: ReturnType<typeof vi.fn> };
  let service: CredentialsService;
  let inShift = true;

  beforeEach(async () => {
    now = new Date('2026-12-02T12:00:00Z');
    account = {
      id: 1, username: 'phucvu01', fullName: 'Phục vụ 01', passwordHash: await hasher.hash('Bia@2026'), pinHash: null,
      role: 'PHUC_VU', status: 'ACTIVE', failedAttempts: 0, lockedUntil: null, createdAt: now,
    };
    // Repository giả giữ một tài khoản trong bộ nhớ.
    const accounts = {
      findByUsername: vi.fn(async (u: string) => (u === account.username ? { ...account } : null)),
      findById: vi.fn(async (id: number) => (id === account.id ? { ...account } : null)),
      incrementFailures: vi.fn(async () => (account = { ...account, failedAttempts: account.failedAttempts + 1 })),
      lock: vi.fn(async (_id: number, until: Date) => (account = { ...account, failedAttempts: 0, lockedUntil: until })),
      resetFailures: vi.fn(async () => (account = { ...account, failedAttempts: 0, lockedUntil: null })),
    };
    audit = { record: vi.fn() };
    service = new CredentialsService(
      accounts as never, hasher, { now: () => now } as never,
      { get: async () => ({ maxAttempts: 5, lockMinutes: 15 }) } as never, audit as never,
      { findOpen: async () => (inShift ? { id: 9 } : null) } as never,
    );
  });

  it('luồng chính: đúng mật khẩu, tên không phân biệt hoa thường và khoảng trắng', async () => {
    const r = await service.login('  PhucVu01 ', 'Bia@2026');
    expect(r).toEqual({ outcome: 'SUCCESS', user: { id: 1, username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' } });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('A2: sai tên và sai mật khẩu trả cùng kết quả, có ghi nhật ký (BR-G05)', async () => {
    expect(await service.login('khongco', 'x')).toEqual({ outcome: 'INVALID_CREDENTIALS' });
    expect(await service.login('phucvu01', 'sai')).toEqual({ outcome: 'INVALID_CREDENTIALS' });
    expect(audit.record).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain('sai"');
  });

  it('A2 → A3: sai 5 lần thì khóa 15 phút, đúng mật khẩu lúc đang khóa vẫn bị từ chối (BR-G03, P11)', async () => {
    for (let i = 0; i < 4; i++) expect((await service.login('phucvu01', 'sai')).outcome).toBe('INVALID_CREDENTIALS');
    expect(await service.login('phucvu01', 'sai')).toEqual({ outcome: 'LOCKED', lockedUntil: new Date('2026-12-02T12:15:00Z') });
    expect((await service.login('phucvu01', 'Bia@2026')).outcome).toBe('LOCKED');
  });

  it('A3: hết thời gian khóa thì đăng nhập lại được, bộ đếm về 0', async () => {
    account.lockedUntil = new Date('2026-12-02T12:15:00Z');
    now = new Date('2026-12-02T12:15:00Z');
    expect((await service.login('phucvu01', 'Bia@2026')).outcome).toBe('SUCCESS');
    expect(account.lockedUntil).toBeNull();
  });

  it('A4: tài khoản vô hiệu hóa bị từ chối dù đúng mật khẩu', async () => {
    account.status = 'DISABLED';
    expect(await service.login('phucvu01', 'Bia@2026')).toEqual({ outcome: 'DISABLED' });
  });

  describe('loginWithPin (UC-G01 A6, A7)', () => {
    beforeEach(async () => {
      account.pinHash = await hasher.hash('1234');
    });

    it('A6: đúng PIN thì đăng nhập, không ghi nhật ký', async () => {
      expect(await service.loginWithPin('PhucVu01', '1234')).toEqual({
        outcome: 'SUCCESS', user: { id: 1, username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' },
      });
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('A6: sai PIN tính chung bộ đếm với mật khẩu, đủ P11 lần thì khóa (BR-G03)', async () => {
      for (let i = 0; i < 2; i++) await service.login('phucvu01', 'sai');
      for (let i = 0; i < 2; i++) expect((await service.loginWithPin('phucvu01', '0000')).outcome).toBe('INVALID_CREDENTIALS');
      expect((await service.loginWithPin('phucvu01', '0000')).outcome).toBe('LOCKED');
      expect((await service.loginWithPin('phucvu01', '1234')).outcome).toBe('LOCKED');
      expect(JSON.stringify(audit.record.mock.calls)).not.toContain('0000');
    });

    it('A7: tài khoản chưa có PIN thì báo riêng, không tính lần sai', async () => {
      account.pinHash = null;
      expect(await service.loginWithPin('phucvu01', '1234')).toEqual({ outcome: 'NO_PIN' });
      expect(account.failedAttempts).toBe(0);
    });

    it('tên không tồn tại trả kết quả như sai PIN', async () => {
      expect(await service.loginWithPin('khongco', '1234')).toEqual({ outcome: 'INVALID_CREDENTIALS' });
    });
  });

  describe('verifySupervisorPin (UC-G04)', () => {
    beforeEach(async () => {
      inShift = true;
      Object.assign(account, { role: 'QUAN_CA', pinHash: await hasher.hash('2468') });
    });

    it('luồng chính: đúng PIN, quản ca đang trong ca', async () => {
      expect(await service.verifySupervisorPin(1, '2468', 'shift:2')).toMatchObject({ id: 1, role: 'QUAN_CA' });
    });

    it('A1: sai PIN đủ P11 lần thì khóa tạm, ghi nhật ký (BR-G03)', async () => {
      for (let i = 0; i < 4; i++) await expect(service.verifySupervisorPin(1, '0000', 'shift:2')).rejects.toThrow('PIN không đúng');
      await expect(service.verifySupervisorPin(1, '0000', 'shift:2')).rejects.toThrow('khóa tạm');
      await expect(service.verifySupervisorPin(1, '2468', 'shift:2')).rejects.toThrow('đang bị khóa');
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'SUPERVISOR_PIN_FAILED', reason: 'WRONG_PIN' }));
    });

    it('không phải quản ca hoặc quản ca chưa nhận ca thì từ chối', async () => {
      inShift = false;
      await expect(service.verifySupervisorPin(1, '2468', 'x')).rejects.toThrow('chưa nhận ca');
      account.role = 'PHUC_VU';
      await expect(service.verifySupervisorPin(1, '2468', 'x')).rejects.toThrow('Không phải tài khoản quản ca');
    });
  });
});
