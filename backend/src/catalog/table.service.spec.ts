import { ConflictException, NotFoundException } from '@nestjs/common';
import type { DbTx } from '../common/prisma.service.js';
import type { TableRepository } from './table.repository.js';
import { TableService } from './table.service.js';

// BR-A10: chỉ mở phiên trên bàn Trống; BR-D01, BR-F10: vòng đời bàn.
const tx = {} as DbTx;

function setup(rows: { id: number; code: string; status: string }[]) {
  const repo = {
    lockByIds: vi.fn().mockResolvedValue(rows),
    setStatus: vi.fn().mockResolvedValue(undefined),
    listAreasWithTables: vi.fn(),
  };
  const service = new TableService(repo as unknown as TableRepository, {} as never);
  return { repo, service };
}

describe('TableService.occupy (BR-A10)', () => {
  it('bàn Trống: đổi sang Có khách', async () => {
    const { repo, service } = setup([{ id: 1, code: 'A01', status: 'AVAILABLE' }]);
    await service.occupy([1], tx);
    expect(repo.setStatus).toHaveBeenCalledWith([1], 'OCCUPIED', tx);
  });

  it('có một bàn đang Có khách: từ chối, không bàn nào bị đổi', async () => {
    const { repo, service } = setup([
      { id: 1, code: 'A01', status: 'AVAILABLE' },
      { id: 2, code: 'A02', status: 'OCCUPIED' },
    ]);
    await expect(service.occupy([1, 2], tx)).rejects.toThrow(ConflictException);
    await expect(service.occupy([1, 2], tx)).rejects.toThrow('A02');
    expect(repo.setStatus).not.toHaveBeenCalled();
  });

  it('bàn không tồn tại: 404', async () => {
    const { service } = setup([]);
    await expect(service.occupy([99], tx)).rejects.toThrow(NotFoundException);
  });

  it('id trùng nhau chỉ tính một lần', async () => {
    const { repo, service } = setup([{ id: 1, code: 'A01', status: 'AVAILABLE' }]);
    await service.occupy([1, 1], tx);
    expect(repo.lockByIds).toHaveBeenCalledWith([1], tx);
  });
});

describe('TableService.release và markCleaned (BR-D01, BR-F10)', () => {
  it('release: Có khách → Chờ dọn', async () => {
    const { repo, service } = setup([{ id: 1, code: 'A01', status: 'OCCUPIED' }]);
    await service.release([1], tx);
    expect(repo.setStatus).toHaveBeenCalledWith([1], 'NEEDS_CLEANING', tx);
  });

  it('markCleaned: Chờ dọn → Trống', async () => {
    const { repo, service } = setup([{ id: 1, code: 'A01', status: 'NEEDS_CLEANING' }]);
    await service.markCleaned([1], tx);
    expect(repo.setStatus).toHaveBeenCalledWith([1], 'AVAILABLE', tx);
  });

  it('bàn đang Có khách không về Trống thẳng được (BR-F10)', async () => {
    const { repo, service } = setup([{ id: 1, code: 'A01', status: 'OCCUPIED' }]);
    await expect(service.markCleaned([1], tx)).rejects.toThrow(ConflictException);
    expect(repo.setStatus).not.toHaveBeenCalled();
  });
});
