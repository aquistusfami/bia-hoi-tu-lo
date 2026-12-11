import { SessionRepository } from './session.repository.js';

describe('SessionRepository QR access (BR-B12)', () => {
  it('only verifies QR tokens for sessions that have not closed', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const client = { serviceSession: { findFirst } };
    const repository = new SessionRepository({ client: () => client } as never);

    await expect(repository.verifyQrToken('expired-token')).resolves.toBe(false);
    expect(findFirst).toHaveBeenCalledWith({
      where: { qrToken: 'expired-token', status: { not: 'CLOSED' } },
      select: { id: true },
    });
  });
});
