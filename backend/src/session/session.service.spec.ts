import { SessionService } from './session.service.js';

describe('SessionService billing integration', () => {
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
