import { describe, expect, it, vi } from 'vitest';
import { findLineLockingSession } from './lock-line.js';

const setup = (found: unknown) => {
  const calls: string[] = [];
  const orders = {
    findLineWithOrder: vi.fn().mockResolvedValue(found),
    findLineWithOrderForUpdate: vi.fn(async (id: number) => {
      calls.push(`line ${id}`);
      return { id };
    }),
  };
  const sessions = {
    findByIdForUpdate: vi.fn(async (id: number) => {
      calls.push(`session ${id}`);
    }),
  };
  const run = (other?: number) =>
    findLineLockingSession(
      orders as never,
      sessions as never,
      11,
      {} as never,
      other,
    );
  return { run, calls };
};

describe('findLineLockingSession (BR-E08, #108)', () => {
  it('khóa phiên trước, dòng món sau', async () => {
    const { run, calls } = setup({ order: { sessionId: 5 } });
    await run();
    expect(calls).toEqual(['session 5', 'line 11']);
  });

  it('hai phiên: khóa theo id tăng dần dù chuyển theo chiều nào', async () => {
    const { run, calls } = setup({ order: { sessionId: 5 } });
    await run(2);
    expect(calls).toEqual(['session 2', 'session 5', 'line 11']);
  });

  it('không có dòng món thì không khóa gì', async () => {
    const { run, calls } = setup(null);
    expect(await run()).toBeNull();
    expect(calls).toEqual([]);
  });
});
