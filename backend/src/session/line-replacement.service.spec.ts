import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type {
  OrderLineStatus,
  SessionStatus,
} from '../generated/prisma/client.js';
import {
  linkReplacementSchema,
  misservedTransferSchema,
} from './line-replacement.schemas.js';
import { LineReplacementService } from './line-replacement.service.js';
import type { LockedLine } from './service-line.repository.js';

// UC-C02 bước 7, A7, A8: BR-C05 (liên kết dòng thay thế), BR-C09 (mang nhầm, bàn nhầm đã dùng và đồng ý trả),
// BR-C06, BR-E03, BR-E05, BR-E08, BR-F01, BR-G05.

const user: AuthUser = { id: 7, username: 'u', fullName: 'U', role: 'PHUC_VU' };
const tx = { tx: true };
const NOW = new Date('2026-12-13T05:00:00Z');

interface LineOpts {
  id?: number;
  sessionId?: number;
  session?: SessionStatus;
  status?: OrderLineStatus;
  qtyServed?: number;
  qtyCancelled?: number;
  qtyReturned?: number;
  qtyWaived?: number;
  replacesId?: number | null;
  version?: number;
}

const line = (o: LineOpts = {}) =>
  ({
    id: o.id ?? 11,
    orderId: 3,
    saleUnitId: 40,
    unitPrice: 60000,
    status: o.status ?? 'SERVED',
    qtyOrdered: 2,
    qtyPrepared: 2,
    qtyServed: o.qtyServed ?? 2,
    qtyCancelled: o.qtyCancelled ?? 0,
    qtyReturned: o.qtyReturned ?? 0,
    qtyWaived: o.qtyWaived ?? 0,
    replacesId: o.replacesId ?? null,
    version: o.version ?? 4,
    saleUnit: { name: 'đĩa', menuItem: { id: 5, name: 'Nem chua rán' } },
    order: {
      id: 3,
      sessionId: o.sessionId ?? 1,
      session: {
        id: o.sessionId ?? 1,
        status: o.session ?? 'SERVING',
        qrToken: 'qr-a',
        assignedStaffId: 7,
        tables: [{ table: { id: 1, code: 'A01', areaId: 1 } }],
      },
    },
  }) as unknown as LockedLine;

const targetSession = (status: SessionStatus = 'SERVING') => ({
  id: 2,
  status,
  qrToken: 'qr-b',
  tables: [{ table: { id: 2, code: 'A02', areaId: 1 } }],
});

function setup(
  opts: {
    locked?: LockedLine | null;
    old?: LockedLine | null;
    target?: ReturnType<typeof targetSession> | null;
    billed?: number[];
  } = {},
) {
  const events: string[] = [];
  const prisma = {
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => {
      const out = await fn(tx);
      events.push('commit');
      return out;
    }),
  };
  const lines = {
    updateCounts: vi.fn().mockResolvedValue(1),
    linkReplacement: vi.fn().mockResolvedValue(1),
    createMisservedLine: vi.fn().mockResolvedValue(99),
  };
  const orders = {
    findLineWithOrderForUpdate: vi
      .fn()
      .mockResolvedValue(opts.locked === undefined ? line() : opts.locked),
    findLineWithOrder: vi
      .fn()
      .mockResolvedValue(
        opts.old === undefined ? line({ id: 5, qtyCancelled: 1 }) : opts.old,
      ),
  };
  const sessions = {
    findByIdForUpdate: vi
      .fn()
      .mockResolvedValue(
        opts.target === undefined ? targetSession() : opts.target,
      ),
    bumpLineVersion: vi.fn().mockResolvedValue(undefined),
    clearItemsChecked: vi.fn().mockResolvedValue(undefined),
  };
  const guard = { lockedLineIds: vi.fn().mockResolvedValue(opts.billed ?? []) };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const gateway = {
    emitToRoom: vi.fn(() => void events.push('emit')),
    notifyQr: vi.fn(),
  };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 7 }) };
  const service = new LineReplacementService(
    prisma as never,
    lines as never,
    orders as never,
    sessions as never,
    guard as never,
    audit as never,
    { now: () => NOW } as never,
    gateway as never,
    shift as never,
  );
  return {
    service,
    lines,
    orders,
    sessions,
    guard,
    audit,
    gateway,
    shift,
    events,
  };
}

const transferInput = (quantity = 1, version = 4) => ({
  targetSessionId: 2,
  quantity,
  version,
});

describe('LineReplacementService.transferMisserved (UC-C02 A8, BR-C09)', () => {
  it('miễn phần đã chuyển ở dòng gốc, thêm dòng Đã phục vụ cùng giá ở phiên bàn nhầm, liên kết dòng gốc', async () => {
    const s = setup();
    const r = await s.service.transferMisserved(
      user,
      11,
      transferInput(1),
      'tablet',
    );

    expect(s.shift.require).toHaveBeenCalledWith(7, tx); // BR-F01
    // BR-E03: phiên đúng không trả phần đã chuyển; số đã phục vụ giữ nguyên.
    expect(s.lines.updateCounts).toHaveBeenCalledWith(
      11,
      4,
      { qtyWaived: 1 },
      tx,
    );
    expect(s.lines.createMisservedLine).toHaveBeenCalledWith(
      {
        sessionId: 2,
        actorId: 7,
        at: NOW,
        saleUnitId: 40,
        unitPrice: 60000,
        quantity: 1,
        replacesId: 11, // BR-C05
        note: 'Mang nhầm từ bàn A01',
      },
      tx,
    );
    // BR-E05: tạm tính cũ của cả hai phiên hết hiệu lực.
    expect(s.sessions.bumpLineVersion).toHaveBeenCalledWith(1, tx);
    expect(s.sessions.bumpLineVersion).toHaveBeenCalledWith(2, tx);
    expect(s.sessions.clearItemsChecked.mock.calls).toEqual([[2, tx]]); // BR-E02: chỉ bàn có thêm món
    expect(r).toEqual({
      sourceLineId: 11,
      sourceSessionId: 1,
      qtyWaived: 1,
      version: 5,
      newLineId: 99,
      targetSessionId: 2,
      quantity: 1,
    });
  });

  it('ghi nhật ký mã riêng, lý do "Phục vụ nhầm" (BR-G05, BR-C06), không cần PIN', async () => {
    const s = setup();
    await s.service.transferMisserved(user, 11, {
      ...transferInput(2),
      note: 'bàn A02 đã ăn',
    });
    expect(s.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ITEM_MISSERVED_TRANSFERRED',
        actorId: 7,
        target: 'order_line:11',
        before: { sessionId: 1, qtyWaived: 0 },
        after: {
          qtyWaived: 2,
          quantity: 2,
          toSessionId: 2,
          toTables: ['A02'],
          newLineId: 99,
        },
        reason: 'Phục vụ nhầm: bàn A02 đã ăn',
      }),
      tx,
    );
    expect(s.audit.record.mock.calls[0][0]).not.toHaveProperty('approverId');
  });

  it('phát realtime cho cả hai phiên và trang QR, chỉ sau commit', async () => {
    const s = setup();
    await s.service.transferMisserved(user, 11, transferInput());
    expect(s.events[0]).toBe('commit');
    expect(s.gateway.emitToRoom).toHaveBeenCalledWith(
      'session:1',
      'line.waived',
      expect.objectContaining({ lineId: 11 }),
    );
    expect(s.gateway.emitToRoom).toHaveBeenCalledWith(
      'session:2',
      'line.served',
      { lineId: 99, sessionId: 2 },
    );
    expect(s.gateway.notifyQr).toHaveBeenCalledWith('qr-b', 'order.sent', {
      lineId: 99,
    });
  });

  it('chỉ chuyển trong phần đã phục vụ chưa trả, chưa miễn (BR-E03): vượt thì 400, không ghi gì', async () => {
    const s = setup({ locked: line({ qtyServed: 2, qtyWaived: 1 }) });
    await expect(
      s.service.transferMisserved(user, 11, transferInput(2)),
    ).rejects.toMatchObject({
      response: { code: 'INVALID_TRANSFER_QUANTITY' },
    });
    expect(s.lines.updateCounts).not.toHaveBeenCalled();
    expect(s.lines.createMisservedLine).not.toHaveBeenCalled();
  });

  it('dòng chưa phục vụ thì không chuyển được', async () => {
    const s = setup({ locked: line({ status: 'READY', qtyServed: 0 }) });
    await expect(
      s.service.transferMisserved(user, 11, transferInput()),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('phiên bản dòng khác → 409 LINE_CHANGED', async () => {
    const s = setup();
    await expect(
      s.service.transferMisserved(user, 11, transferInput(1, 3)),
    ).rejects.toMatchObject({
      response: { code: 'LINE_CHANGED' },
    });
  });

  it('máy khác vừa sửa dòng (updateCounts = 0) → 409, không tạo dòng mới', async () => {
    const s = setup();
    s.lines.updateCounts.mockResolvedValue(0);
    await expect(
      s.service.transferMisserved(user, 11, transferInput()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(s.lines.createMisservedLine).not.toHaveBeenCalled();
  });

  it('bàn nhận nhầm phải là phiên khác', async () => {
    const s = setup();
    await expect(
      s.service.transferMisserved(user, 11, {
        ...transferInput(),
        targetSessionId: 1,
      }),
    ).rejects.toMatchObject({ response: { code: 'SAME_SESSION' } });
  });

  it('phiên bàn nhầm không có → 404; đã thanh toán hoặc đóng → 409', async () => {
    await expect(
      setup({ target: null }).service.transferMisserved(
        user,
        11,
        transferInput(),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    for (const st of ['PAID', 'CLOSED'] as SessionStatus[])
      await expect(
        setup({ target: targetSession(st) }).service.transferMisserved(
          user,
          11,
          transferInput(),
        ),
      ).rejects.toMatchObject({
        response: { code: 'TARGET_SESSION_NOT_OPEN' },
      });
  });

  it('phiên của dòng gốc đã thanh toán → 409 SESSION_NOT_OPEN', async () => {
    const s = setup({ locked: line({ session: 'PAID' }) });
    await expect(
      s.service.transferMisserved(user, 11, transferInput()),
    ).rejects.toMatchObject({
      response: { code: 'SESSION_NOT_OPEN' },
    });
  });

  it('dòng thuộc hóa đơn đã thu tiền → 409 LINE_BILLED (BR-E08)', async () => {
    const s = setup({ billed: [11] });
    await expect(
      s.service.transferMisserved(user, 11, transferInput()),
    ).rejects.toMatchObject({
      response: { code: 'LINE_BILLED' },
    });
    expect(s.lines.updateCounts).not.toHaveBeenCalled();
  });
});

describe('LineReplacementService.link (BR-C05)', () => {
  it('liên kết dòng mới với dòng cũ đã hủy, ghi nhật ký, phát realtime sau commit', async () => {
    const s = setup({
      locked: line({ id: 12, status: 'NOT_SENT', qtyServed: 0 }),
    });
    const r = await s.service.link(user, 12, { replacesId: 5 }, 'tablet');
    expect(s.lines.linkReplacement).toHaveBeenCalledWith(12, 5, tx);
    expect(s.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'LINE_LINKED',
        target: 'order_line:12',
        after: { replacesId: 5 },
      }),
      tx,
    );
    expect(r).toEqual({ lineId: 12, replacesId: 5, sessionId: 1 });
    expect(s.events).toEqual(['commit', 'emit']);
    expect(s.gateway.emitToRoom).toHaveBeenCalledWith(
      'session:1',
      'line.linked',
      r,
    );
  });

  it('dòng cũ được miễn tiền (làm lại, A7) cũng liên kết được', async () => {
    const s = setup({
      locked: line({ id: 12 }),
      old: line({ id: 5, qtyWaived: 1 }),
    });
    await expect(
      s.service.link(user, 12, { replacesId: 5 }),
    ).resolves.toMatchObject({ replacesId: 5 });
  });

  it('dòng cũ chưa hủy hay miễn tiền phần nào → 400 NOT_REPLACEABLE', async () => {
    const s = setup({ locked: line({ id: 12 }), old: line({ id: 5 }) });
    await expect(
      s.service.link(user, 12, { replacesId: 5 }),
    ).rejects.toMatchObject({
      response: { code: 'NOT_REPLACEABLE' },
    });
    expect(s.lines.linkReplacement).not.toHaveBeenCalled();
  });

  it('khác phiên → 400 DIFFERENT_SESSION', async () => {
    const s = setup({
      locked: line({ id: 12 }),
      old: line({ id: 5, sessionId: 2, qtyCancelled: 1 }),
    });
    await expect(
      s.service.link(user, 12, { replacesId: 5 }),
    ).rejects.toMatchObject({
      response: { code: 'DIFFERENT_SESSION' },
    });
  });

  it('dòng mới gọi trước dòng cũ, hoặc tự liên kết chính nó → 400', async () => {
    const s = setup({
      locked: line({ id: 4 }),
      old: line({ id: 5, qtyCancelled: 1 }),
    });
    await expect(
      s.service.link(user, 4, { replacesId: 5 }),
    ).rejects.toMatchObject({ response: { code: 'INVALID_LINK' } });
    await expect(
      s.service.link(user, 5, { replacesId: 5 }),
    ).rejects.toMatchObject({ response: { code: 'INVALID_LINK' } });
  });

  it('dòng mới đã liên kết, hoặc máy khác vừa liên kết → 409 ALREADY_LINKED', async () => {
    const a = setup({ locked: line({ id: 12, replacesId: 3 }) });
    await expect(
      a.service.link(user, 12, { replacesId: 5 }),
    ).rejects.toMatchObject({ response: { code: 'ALREADY_LINKED' } });
    const b = setup({ locked: line({ id: 12 }) });
    b.lines.linkReplacement.mockResolvedValue(0);
    await expect(
      b.service.link(user, 12, { replacesId: 5 }),
    ).rejects.toMatchObject({ response: { code: 'ALREADY_LINKED' } });
    expect(b.audit.record).not.toHaveBeenCalled();
  });

  it('dòng cũ không có → 404; phiên đã đóng → 409', async () => {
    await expect(
      setup({ locked: line({ id: 12 }), old: null }).service.link(user, 12, {
        replacesId: 5,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      setup({ locked: line({ id: 12, session: 'CLOSED' }) }).service.link(
        user,
        12,
        { replacesId: 5 },
      ),
    ).rejects.toMatchObject({ response: { code: 'SESSION_NOT_OPEN' } });
  });
});

describe('schema', () => {
  it('chuyển: số lượng nguyên ≥ 1, ghi chú ≤ 200 ký tự', () => {
    expect(
      misservedTransferSchema.safeParse({
        targetSessionId: 2,
        quantity: 0,
        version: 1,
      }).success,
    ).toBe(false);
    expect(
      misservedTransferSchema.safeParse({
        targetSessionId: 2,
        quantity: 1.5,
        version: 1,
      }).success,
    ).toBe(false);
    expect(
      misservedTransferSchema.safeParse({
        targetSessionId: 2,
        quantity: 1,
        version: 1,
        note: 'x'.repeat(201),
      }).success,
    ).toBe(false);
    expect(
      misservedTransferSchema.safeParse({
        targetSessionId: 2,
        quantity: 1,
        version: 0,
      }).success,
    ).toBe(true);
  });

  it('liên kết: replacesId nguyên dương', () => {
    expect(linkReplacementSchema.safeParse({ replacesId: 0 }).success).toBe(
      false,
    );
    expect(linkReplacementSchema.safeParse({ replacesId: 5 }).success).toBe(
      true,
    );
  });
});
