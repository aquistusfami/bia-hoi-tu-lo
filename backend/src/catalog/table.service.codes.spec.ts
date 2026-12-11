import type { DbTx } from '../common/prisma.service.js';
import type { TableRepository } from './table.repository.js';
import { TableService } from './table.service.js';

// Sự kiện chuyển bàn cần mã bàn đích để báo bếp/quầy (BR-D02).
describe('TableService trả mã bàn đã đổi', () => {
  it('occupy trả mã các bàn theo thứ tự id', async () => {
    const repo = {
      lockByIds: vi.fn().mockResolvedValue([
        { id: 1, code: 'A01', status: 'AVAILABLE' },
        { id: 2, code: 'A02', status: 'AVAILABLE' },
      ]),
      setStatus: vi.fn().mockResolvedValue(undefined),
    };
    const service = new TableService(repo as unknown as TableRepository, {} as never);
    await expect(service.occupy([2, 1], {} as DbTx)).resolves.toEqual(['A01', 'A02']);
  });
});
