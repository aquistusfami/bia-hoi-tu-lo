import type { DbTx } from '../common/prisma.service.js';
import type { OrderRepository } from './order.repository.js';
import type { SessionRepository } from './session.repository.js';

/**
 * Khóa phiên rồi mới khóa dòng món, cùng thứ tự với thanh toán (SessionService.getForBilling) để
 * không sửa được dòng vừa thu tiền (BR-E08) và không khóa chéo (#108). Liên quan hai phiên thì
 * khóa theo id tăng dần. Trả null khi không có dòng món.
 */
export async function findLineLockingSession(
  orders: OrderRepository,
  sessions: SessionRepository,
  lineId: number,
  tx: DbTx,
  otherSessionId?: number,
) {
  const found = await orders.findLineWithOrder(lineId, tx);
  if (!found) return null;
  const ids = new Set([found.order.sessionId]);
  if (otherSessionId !== undefined) ids.add(otherSessionId);
  for (const id of [...ids].sort((a, b) => a - b))
    await sessions.findByIdForUpdate(id, tx);
  return orders.findLineWithOrderForUpdate(lineId, tx);
}
