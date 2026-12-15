import { AccountRepository } from './account.repository.js';
import { AccountService } from './account.service.js';

describe('AccountService & AccountRepository receiver queries (UC-F01 A1, UC-F02)', () => {
  const expectedWhere = (exceptId: number) => ({
    status: 'ACTIVE',
    role: { in: ['PHUC_VU', 'QUAN_CA'] },
    id: { not: exceptId },
  });

  it('AccountRepository.listReceivers dùng đúng điều kiện lọc và hỗ trợ tx', async () => {
    const rows = [{ id: 2, fullName: 'Phục vụ 02', role: 'PHUC_VU' }];
    const prisma = { account: { findMany: vi.fn(async () => rows) } };
    const tx = { account: { findMany: vi.fn(async () => rows) } };
    const repo = new AccountRepository(prisma as never);

    expect(await repo.listReceivers(1)).toEqual(rows);
    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: expectedWhere(1),
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, role: true },
    });

    expect(await repo.listReceivers(1, tx as never)).toEqual(rows);
    expect(tx.account.findMany).toHaveBeenCalledWith({
      where: expectedWhere(1),
      orderBy: { fullName: 'asc' },
      select: { id: true, fullName: true, role: true },
    });
  });

  it('AccountRepository.isReceiver dùng đúng điều kiện lọc trong tx hoặc prisma mặc định', async () => {
    const prisma = { account: { count: vi.fn(async () => 0) } };
    const tx = { account: { count: vi.fn(async () => 1) } };
    const repo = new AccountRepository(prisma as never);

    expect(await repo.isReceiver(2, 1, tx as never)).toBe(true);
    expect(tx.account.count).toHaveBeenCalledWith({ where: { AND: [expectedWhere(1), { id: 2 }] } });
    expect(prisma.account.count).not.toHaveBeenCalled();

    expect(await repo.isReceiver(4, 1)).toBe(false);
    expect(prisma.account.count).toHaveBeenCalledWith({ where: { AND: [expectedWhere(1), { id: 4 }] } });
  });

  it('AccountService ủy quyền listReceivers và isReceiver kèm tx sang AccountRepository', async () => {
    const repo = {
      listReceivers: vi.fn(async () => [{ id: 2, fullName: 'Phục vụ 02', role: 'PHUC_VU' }]),
      isReceiver: vi.fn(async () => true),
    };
    const tx = { marker: 'tx' };
    const service = new AccountService({} as never, repo as never, {} as never, {} as never);

    expect(await service.listReceivers(1)).toEqual([{ id: 2, fullName: 'Phục vụ 02', role: 'PHUC_VU' }]);
    expect(repo.listReceivers).toHaveBeenCalledWith(1, undefined);

    expect(await service.isReceiver(2, 1, tx as never)).toBe(true);
    expect(repo.isReceiver).toHaveBeenCalledWith(2, 1, tx);
  });
});
