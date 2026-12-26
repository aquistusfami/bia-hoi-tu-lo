import { NotFoundException } from '@nestjs/common';
import { SessionService } from './session.service.js';

describe('SessionService billing integration', () => {
  it('returns only public session and order data for an active QR token (BR-B12)', async () => {
    const sessions = {
      findQrTracking: vi.fn().mockResolvedValue({
        tables: [{ table: { code: 'A01', area: { name: 'Sân trước' } } }],
        orders: [
          {
            lines: [
              {
                id: 45,
                status: 'READY',
                qtyOrdered: 2,
                qtyCancelled: 1,
                saleUnit: { name: 'Cốc', menuItem: { name: 'Bia hơi' } },
              },
            ],
          },
        ],
      }),
    };
    const service = new SessionService({} as never, sessions as never, {} as never);

    await expect(service.getQrTracking('active-token')).resolves.toEqual({
      tables: [{ code: 'A01', area: 'Sân trước' }],
      lines: [
        {
          id: 45,
          menuItemName: 'Bia hơi',
          saleUnitName: 'Cốc',
          qty: 1,
          status: 'READY',
        },
      ],
    });
    expect(sessions.findQrTracking).toHaveBeenCalledWith('active-token');
  });

  it('BR-F05: dòng xong một phần thì biên bản tách phần đang làm và phần chờ mang ra', async () => {
    const saleUnit = { name: 'đĩa', menuItem: { name: 'Nem' } };
    const line = { id: 7, status: 'IN_PROGRESS', qtyOrdered: 5, qtyPrepared: 3, qtyServed: 1, qtyCancelled: 0, saleUnit, _count: { cancelRequests: 0 } };
    const tx = { serviceSession: { findMany: vi.fn().mockResolvedValue([{ id: 1, status: 'SERVING', tables: [], orders: [{ lines: [line] }] }]) } };
    const service = new SessionService({} as never, {} as never, {} as never);
    const [open] = await service.getOpenWorkForStaff(1, [], tx as never);
    expect(open.lines).toEqual([
      { orderLineId: 7, item: 'Nem (đĩa)', qty: 2, status: 'IN_PROGRESS' },
      { orderLineId: 7, item: 'Nem (đĩa)', qty: 2, status: 'READY' },
    ]);
  });

  it('BR-F02: nhận bàn giao chuyển phiên trong khu vực và phiên khu khác mà người giao còn phụ trách', async () => {
    const tx = { serviceSession: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) } };
    const service = new SessionService({} as never, {} as never, {} as never);
    await service.transferAssignedStaff([1], 2, [{ staffId: 5, sessionIds: [21] }], tx as never);
    expect(tx.serviceSession.updateMany).toHaveBeenCalledWith({
      where: {
        status: { not: 'CLOSED' },
        OR: [{ tables: { some: { detachedAt: null, table: { areaId: { in: [1] } } } } }, { assignedStaffId: 5, id: { in: [21] } }],
      },
      data: { assignedStaffId: 2 },
    });
  });

  it('BR-B12: giữ số lượng ban đầu của món đã hủy toàn bộ', async () => {
    const line = { id: 7, status: 'CANCELLED', qtyOrdered: 3, qtyCancelled: 3, saleUnit: { name: 'Cốc', menuItem: { name: 'Trà đá' } } };
    const sessions = { findQrTracking: vi.fn().mockResolvedValue({ tables: [], orders: [{ lines: [line] }] }) };
    const service = new SessionService({} as never, sessions as never, {} as never);
    expect((await service.getQrTracking('token')).lines[0]).toMatchObject({ qty: 3, status: 'CANCELLED' });
  });

  it('rejects invalid or closed QR tokens (BR-B12)', async () => {
    const sessions = { findQrTracking: vi.fn().mockResolvedValue(null) };
    const service = new SessionService({} as never, sessions as never, {} as never);

    await expect(service.getQrTracking('expired-token')).rejects.toThrow(NotFoundException);
  });

  it('locks the session and returns billable lines in orderLineId shape', async () => {
    const tx = {};
    const sessions = {
      findByIdForUpdate: vi.fn().mockResolvedValue({ id: 12 }),
      findOpenForBilling: vi.fn().mockResolvedValue({
        id: 12,
        status: 'SERVING',
        lineVersion: 4,
        assignedStaffId: 7,
        orders: [
          {
            lines: [
              {
                id: 45,
                saleUnitId: 3,
                unitPrice: 12000,
                qtyServed: 2,
                qtyReturned: 0,
                qtyWaived: 1,
                bottlesReturned: 0,
              },
            ],
          },
        ],
      }),
    };
    const service = new SessionService(
      {} as never,
      sessions as never,
      { registerQrVerifier: vi.fn() } as never,
    );

    await expect(service.getForBilling(12, tx as never)).resolves.toEqual({
      status: 'SERVING',
      lineVersion: 4,
      lines: [
        {
          orderLineId: 45,
          saleUnitId: 3,
          unitPrice: 12000,
          qtyServed: 2,
          qtyReturned: 0,
          qtyWaived: 1,
          bottlesReturned: 0,
        },
      ],
    });
    expect(sessions.findByIdForUpdate).toHaveBeenCalledWith(12, tx);
  });
});
