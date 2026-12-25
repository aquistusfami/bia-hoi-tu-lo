import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth-user.js';
import type { Role, SessionStatus } from '../generated/prisma/client.js';
import { ReturnRequestService } from './return-request.service.js';

// UC-E01 bước 4–7 (trả đồ): BR-C08, BR-E03, BR-E04, BR-E05, BR-E15, BR-F01, BR-G04, BR-G05; A3, A4, A5.

const user = (role: Role = 'PHUC_VU', id = 7): AuthUser => ({
  id,
  username: 'u',
  fullName: 'U',
  role,
});
const tx = { tx: true };
const NOW = new Date('2026-12-11T10:00:00Z');

const unitChai = {
  name: 'chai',
  returnable: true,
  bottlesPerUnit: null,
  refundPerBottle: null,
  menuItem: { name: 'Bia Hà Nội chai' },
};
const unitKet = {
  name: 'két',
  returnable: true,
  bottlesPerUnit: 20,
  refundPerBottle: 19000,
  menuItem: { name: 'Bia Hà Nội chai' },
};
const unitCoc = {
  name: 'cốc',
  returnable: false,
  bottlesPerUnit: null,
  refundPerBottle: null,
  menuItem: { name: 'Bia hơi' },
};

const lockedLine = (
  p: Record<string, unknown> = {},
  status: SessionStatus = 'AWAITING_PAYMENT',
) => ({
  id: 11,
  status: 'SERVED',
  qtyServed: 10,
  qtyReturned: 0,
  qtyWaived: 0,
  bottlesReturned: 0,
  version: 4,
  saleUnit: unitChai,
  order: { sessionId: 1, sentAt: NOW, session: { id: 1, status, qrToken: 'qr-abc' } },
  ...p,
});

const pendingRow = (p: Record<string, unknown> = {}) => ({
  id: 50,
  orderLineId: 11,
  quantity: 3,
  status: 'PENDING',
  requestedById: 7,
  ...p,
});

function setup(
  opts: {
    line?: ReturnType<typeof lockedLine> | null;
    request?: ReturnType<typeof pendingRow> | null;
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
  const request = opts.request === undefined ? pendingRow() : opts.request;
  const returns = {
    findServedLines: vi.fn(),
    findPendingForLine: vi.fn().mockResolvedValue(null),
    create: vi.fn(async (d: { orderLineId: number }) => ({
      id: 60 + d.orderLineId,
    })),
    findById: vi.fn().mockResolvedValue(request),
    findByIdForUpdate: vi.fn().mockResolvedValue(request),
    findPending: vi.fn(),
    countPendingForSession: vi.fn().mockResolvedValue(0),
    resolve: vi.fn().mockResolvedValue(1),
    updateLineReturned: vi.fn().mockResolvedValue(1),
  };
  const line = opts.line === undefined ? lockedLine() : opts.line;
  const orders = {
    findLineWithOrder: vi.fn().mockResolvedValue({ order: { sessionId: 1 } }),
    findLineWithOrderForUpdate: vi.fn().mockResolvedValue(line),
  };
  const sessions = {
    findByIdForUpdate: vi
      .fn()
      .mockResolvedValue({ id: 1, status: 'AWAITING_PAYMENT' }),
    findById: vi.fn().mockResolvedValue({ id: 1 }),
    findUnservedLines: vi.fn().mockResolvedValue([]),
    markItemsChecked: vi.fn().mockResolvedValue(undefined),
    bumpLineVersion: vi.fn().mockResolvedValue(undefined),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const gateway = {
    notifyStation: vi.fn(() => void events.push('station')),
    emitToRoom: vi.fn(() => void events.push('room')),
    emitToRooms: vi.fn(() => void events.push('rooms')),
    notifyUser: vi.fn(() => void events.push('user')),
    notifyQr: vi.fn(() => void events.push('qr')),
  };
  const shift = {
    require: vi
      .fn()
      .mockResolvedValue({ id: 1, staffId: 7, supervisorId: 9, areaIds: [] }),
  };
  const clock = { now: () => NOW };
  // BR-E15: mặc định không dòng nào thuộc hóa đơn đã thu tiền.
  const billed = { lockedLineIds: vi.fn().mockResolvedValue([]) };
  const credentials = {
    verifySupervisorPin: vi.fn().mockResolvedValue({ id: 9 }),
  };
  const service = new ReturnRequestService(
    prisma as never,
    returns as never,
    orders as never,
    sessions as never,
    audit as never,
    gateway as never,
    shift as never,
    clock as never,
    billed as never,
    credentials as never,
  );
  return {
    service,
    returns,
    orders,
    sessions,
    audit,
    gateway,
    shift,
    billed,
    credentials,
    events,
  };
}

const codeOf = (e: unknown) =>
  ((e as ConflictException).getResponse() as { code?: string }).code;

describe('ReturnRequestService.listReturnable (bước 4)', () => {
  it('mọi món còn tính tiền, chỉ chai/lon/két nhập được số trả (BR-E02, P07); trừ số đang chờ; bỏ dòng đã trả hết', async () => {
    const { service, returns } = setup();
    returns.findServedLines.mockResolvedValue([
      {
        ...lockedLine(),
        returnRequests: [
          {
            id: 5,
            quantity: 4,
            createdAt: NOW,
            requestedBy: { fullName: 'PV 01' },
          },
        ],
      },
      { ...lockedLine({ id: 12, saleUnit: unitCoc }), returnRequests: [] },
      {
        ...lockedLine({
          id: 13,
          saleUnit: unitKet,
          qtyServed: 2,
          bottlesReturned: 5,
        }),
        returnRequests: [],
      },
      {
        ...lockedLine({ id: 14, qtyReturned: 10, status: 'RETURNED' }),
        returnRequests: [],
      },
    ]);
    const rows = await service.listReturnable(1);
    expect(
      rows.map((r) => [r.lineId, r.returnable, r.byBottle, r.maxReturn]),
    ).toEqual([
      [11, true, false, 6],
      [12, false, false, 0],
      [13, true, true, 35],
    ]);
    expect(rows[0].pending).toMatchObject({
      id: 5,
      quantity: 4,
      requestedBy: 'PV 01',
    });
  });

  it('bỏ dòng đã thuộc hóa đơn đã thu tiền (BR-E15)', async () => {
    const { service, returns, billed } = setup();
    returns.findServedLines.mockResolvedValue([
      { ...lockedLine(), returnRequests: [] },
      { ...lockedLine({ id: 12 }), returnRequests: [] },
    ]);
    billed.lockedLineIds.mockResolvedValue([11]);
    const rows = await service.listReturnable(1);
    expect(billed.lockedLineIds).toHaveBeenCalledWith([11, 12], undefined);
    expect(rows.map((r) => r.lineId)).toEqual([12]);
  });

  it('phiên không tồn tại: 404', async () => {
    const { service, sessions } = setup();
    sessions.findById.mockResolvedValue(null);
    await expect(service.listReturnable(9)).rejects.toThrow(NotFoundException);
  });
});

describe('ReturnRequestService.request (bước 5–6)', () => {
  it('tạo yêu cầu, ghi nhật ký, chưa đổi số tính tiền; báo quầy bia sau commit', async () => {
    const { service, returns, sessions, audit, gateway, events } = setup();
    const out = await service.request(
      user(),
      1,
      { lines: [{ orderLineId: 11, quantity: 3, version: 4 }] },
      'ipad',
    );
    expect(out).toEqual([{ id: 71, lineId: 11, quantity: 3 }]);
    expect(returns.create).toHaveBeenCalledWith(
      { orderLineId: 11, quantity: 3, requestedById: 7 },
      tx,
    );
    expect(returns.updateLineReturned).not.toHaveBeenCalled();
    expect(sessions.bumpLineVersion).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RETURN_REQUESTED',
        actorId: 7,
        device: 'ipad',
        target: 'order_line:11',
        reason: expect.stringContaining('BR-C08'), // BR-G05: có lý do
      }),
      tx,
    );
    expect(events).toEqual(['commit', 'station', 'room']);
    expect(gateway.notifyStation).toHaveBeenCalledWith(
      'BAR',
      'return.requested',
      expect.objectContaining({ sessionId: 1 }),
    );
  });

  it('khóa dòng theo id tăng dần', async () => {
    const { service, orders } = setup();
    orders.findLineWithOrderForUpdate.mockImplementation(async (id: number) =>
      lockedLine({ id }),
    );
    await service.request(user(), 1, {
      lines: [
        { orderLineId: 13, quantity: 1, version: 4 },
        { orderLineId: 11, quantity: 1, version: 4 },
      ],
    });
    expect(
      orders.findLineWithOrderForUpdate.mock.calls.map((c) => c[0]),
    ).toEqual([11, 13]);
  });

  it.each([
    [
      'vượt số còn trả được (A3)',
      lockedLine({ qtyReturned: 8 }),
      3,
      'INVALID_RETURN_QUANTITY',
    ],
    [
      'bia hơi đã rót (P07)',
      lockedLine({ saleUnit: unitCoc }),
      1,
      'RETURN_NOT_ALLOWED',
    ],
    [
      'dòng của phiên khác',
      lockedLine({
        order: {
          sessionId: 2,
          session: { id: 2, status: 'SERVING', qrToken: 'x' },
        },
      }),
      1,
      'LINE_NOT_IN_SESSION',
    ],
  ] as const)('%s: 400, không ghi', async (_n, line, quantity, code) => {
    const { service, returns, gateway } = setup({ line });
    const err = await service
      .request(user(), 1, {
        lines: [{ orderLineId: 11, quantity, version: 4 }],
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(codeOf(err)).toBe(code);
    expect(returns.create).not.toHaveBeenCalled();
    expect(gateway.notifyStation).not.toHaveBeenCalled();
  });

  it('két trả theo chai: tối đa (phục vụ − miễn) × số chai (BR-E04)', async () => {
    const { service, returns } = setup({
      line: lockedLine({ saleUnit: unitKet, qtyServed: 2 }),
    });
    await service.request(user(), 1, {
      lines: [{ orderLineId: 11, quantity: 40, version: 4 }],
    });
    expect(returns.create).toHaveBeenCalledWith(
      expect.objectContaining({ quantity: 40 }),
      tx,
    );
    const err = await service
      .request(user(), 1, {
        lines: [{ orderLineId: 11, quantity: 41, version: 4 }],
      })
      .catch((e: unknown) => e);
    expect(codeOf(err)).toBe('INVALID_RETURN_QUANTITY');
  });

  it('sai version: 409 LINE_CHANGED', async () => {
    const { service } = setup();
    const err = await service
      .request(user(), 1, {
        lines: [{ orderLineId: 11, quantity: 1, version: 3 }],
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(codeOf(err)).toBe('LINE_CHANGED');
  });

  it('dòng đã có yêu cầu chờ: 409 RETURN_PENDING', async () => {
    const { service, returns } = setup();
    returns.findPendingForLine.mockResolvedValue(pendingRow());
    const err = await service
      .request(user(), 1, {
        lines: [{ orderLineId: 11, quantity: 1, version: 4 }],
      })
      .catch((e: unknown) => e);
    expect(codeOf(err)).toBe('RETURN_PENDING');
  });

  it.each(['PAID', 'CLOSED'] as const)(
    'phiên %s: 409 SESSION_NOT_OPEN',
    async (status) => {
      const { service } = setup({ line: lockedLine({}, status) });
      const err = await service
        .request(user(), 1, {
          lines: [{ orderLineId: 11, quantity: 1, version: 4 }],
        })
        .catch((e: unknown) => e);
      expect(codeOf(err)).toBe('SESSION_NOT_OPEN');
    },
  );

  it('chưa nhận ca: 403, không khóa dòng (BR-F01)', async () => {
    const { service, shift, orders } = setup();
    shift.require.mockRejectedValue(new ForbiddenException('Bạn chưa nhận ca'));
    await expect(
      service.request(user(), 1, {
        lines: [{ orderLineId: 11, quantity: 1, version: 4 }],
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(orders.findLineWithOrderForUpdate).not.toHaveBeenCalled();
  });

  it('không thấy dòng: 404', async () => {
    const { service } = setup({ line: null });
    await expect(
      service.request(user(), 1, {
        lines: [{ orderLineId: 99, quantity: 1, version: 0 }],
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('ReturnRequestService.request: dòng đã thu tiền (BR-E15, N3 audit 14/12)', () => {
  it('dòng thuộc hóa đơn Trả một phần / Đã thanh toán: 409 LINE_BILLED, không tạo yêu cầu', async () => {
    const { service, returns, billed, audit } = setup({
      line: lockedLine({}, 'SERVING'), // khách gọi thêm sau khi trả xong: phiên quay về Đang phục vụ (BR-B01)
    });
    billed.lockedLineIds.mockResolvedValue([11]);
    const err = await service
      .request(user(), 1, {
        lines: [{ orderLineId: 11, quantity: 2, version: 4 }],
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(codeOf(err)).toBe('LINE_BILLED');
    expect(billed.lockedLineIds).toHaveBeenCalledWith([11], tx);
    expect(returns.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('ReturnRequestService.confirm (bước 7, A4)', () => {
  const bar = user('QUAY_BIA', 3);

  it('đơn vị thường: cộng qtyReturned, tăng lineVersion (BR-E05), nhật ký tách người ghi và người xác nhận (BR-G04)', async () => {
    const { service, returns, sessions, audit, events } = setup();
    const view = await service.confirm(bar, 50, { confirmedQty: 3 }, 'quay');
    expect(returns.updateLineReturned).toHaveBeenCalledWith(
      11,
      4,
      { qtyReturned: 3, bottlesReturned: 0, status: 'SERVED' },
      tx,
    );
    expect(sessions.bumpLineVersion).toHaveBeenCalledWith(1, tx);
    expect(returns.resolve).toHaveBeenCalledWith(
      50,
      {
        status: 'CONFIRMED',
        confirmedQty: 3,
        confirmedById: 3,
        resolvedAt: NOW,
      },
      tx,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RETURN_CONFIRMED',
        actorId: 7,
        approverId: 3,
        target: 'order_line:11',
        reason: expect.stringContaining('BR-C08'), // BR-G05
      }),
      tx,
    );
    expect(view).toMatchObject({
      id: 50,
      status: 'CONFIRMED',
      confirmedQty: 3,
      lineStatus: 'SERVED',
    });
    expect(events).toEqual(['commit', 'user', 'room', 'station']); // trạng thái dòng không đổi: không báo QR
  });

  it('nhận ít hơn số ghi (A4): chỉ ghi số quầy nhận', async () => {
    const { service, returns } = setup();
    await service.confirm(bar, 50, { confirmedQty: 1 });
    expect(returns.updateLineReturned).toHaveBeenCalledWith(
      11,
      4,
      expect.objectContaining({ qtyReturned: 1 }),
      tx,
    );
  });

  it('két: cộng bottlesReturned (BR-E04)', async () => {
    const { service, returns } = setup({
      line: lockedLine({ saleUnit: unitKet, qtyServed: 2 }),
      request: pendingRow({ quantity: 5 }),
    });
    await service.confirm(bar, 50, { confirmedQty: 5 });
    expect(returns.updateLineReturned).toHaveBeenCalledWith(
      11,
      4,
      { qtyReturned: 0, bottlesReturned: 5, status: 'SERVED' },
      tx,
    );
  });

  it('trả hết: dòng Đã trả, báo trang QR sau commit (BR-B12)', async () => {
    const { service, gateway } = setup({ line: lockedLine({ qtyServed: 3 }) });
    const view = await service.confirm(bar, 50, { confirmedQty: 3 });
    expect(view.lineStatus).toBe('RETURNED');
    expect(gateway.notifyQr).toHaveBeenCalledWith(
      'qr-abc',
      'line.status_changed',
      { lineId: 11, status: 'RETURNED' },
    );
  });

  it('hóa đơn có dòng này đã thu tiền trước khi quầy xác nhận: 409 LINE_BILLED, không đổi dòng (BR-E15)', async () => {
    const { service, returns, sessions, billed } = setup();
    billed.lockedLineIds.mockResolvedValue([11]);
    const err = await service
      .confirm(bar, 50, { confirmedQty: 3 })
      .catch((e: unknown) => e);
    expect(codeOf(err)).toBe('LINE_BILLED');
    expect(returns.updateLineReturned).not.toHaveBeenCalled();
    expect(sessions.bumpLineVersion).not.toHaveBeenCalled();
    expect(returns.resolve).not.toHaveBeenCalled();
    // Ghi nhận 0 vẫn được, để đóng yêu cầu (không để kẹt tạm tính, A5).
    await service.confirm(bar, 50, { confirmedQty: 0 });
    expect(returns.resolve).toHaveBeenCalledWith(
      50,
      expect.objectContaining({ status: 'CONFIRMED', confirmedQty: 0 }),
      tx,
    );
  });

  it('nhận 0: đóng yêu cầu, không đổi dòng, không tăng lineVersion', async () => {
    const { service, returns, sessions } = setup();
    await service.confirm(bar, 50, { confirmedQty: 0 });
    expect(returns.updateLineReturned).not.toHaveBeenCalled();
    expect(sessions.bumpLineVersion).not.toHaveBeenCalled();
    expect(returns.resolve).toHaveBeenCalledWith(
      50,
      expect.objectContaining({ status: 'CONFIRMED', confirmedQty: 0 }),
      tx,
    );
  });

  it('nhận nhiều hơn số ghi: 400', async () => {
    const { service, returns } = setup();
    const err = await service
      .confirm(bar, 50, { confirmedQty: 4 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(codeOf(err)).toBe('INVALID_RETURN_QUANTITY');
    expect(returns.updateLineReturned).not.toHaveBeenCalled();
  });

  it('dòng đã đổi khiến số trả vượt (ví dụ vừa miễn tiền): 400, không ghi', async () => {
    const { service, returns } = setup({
      line: lockedLine({ qtyServed: 3, qtyWaived: 2 }),
    });
    const err = await service
      .confirm(bar, 50, { confirmedQty: 3 })
      .catch((e: unknown) => e);
    expect(codeOf(err)).toBe('INVALID_RETURN_QUANTITY');
    expect(returns.resolve).not.toHaveBeenCalled();
  });

  it('yêu cầu đã xử lý: 409 RETURN_NOT_PENDING', async () => {
    const { service } = setup({ request: pendingRow({ status: 'WITHDRAWN' }) });
    const err = await service
      .confirm(bar, 50, { confirmedQty: 1 })
      .catch((e: unknown) => e);
    expect(codeOf(err)).toBe('RETURN_NOT_PENDING');
  });

  it('khóa dòng món trước, rồi mới khóa yêu cầu', async () => {
    const { service, orders, returns } = setup();
    await service.confirm(bar, 50, { confirmedQty: 1 });
    expect(
      orders.findLineWithOrderForUpdate.mock.invocationCallOrder[0],
    ).toBeLessThan(returns.findByIdForUpdate.mock.invocationCallOrder[0]);
  });

  it('không thấy yêu cầu: 404', async () => {
    const { service } = setup({ request: null });
    await expect(service.confirm(bar, 99, { confirmedQty: 1 })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('phiên đã thanh toán: 409 SESSION_NOT_OPEN', async () => {
    const { service } = setup({ line: lockedLine({}, 'PAID') });
    const err = await service
      .confirm(bar, 50, { confirmedQty: 1 })
      .catch((e: unknown) => e);
    expect(codeOf(err)).toBe('SESSION_NOT_OPEN');
  });
});

describe('ReturnRequestService.withdraw (A5)', () => {
  it('rút yêu cầu: WITHDRAWN, ghi nhật ký, không đổi dòng', async () => {
    const { service, returns, audit, sessions } = setup();
    const out = await service.withdraw(user(), 50);
    expect(returns.resolve).toHaveBeenCalledWith(
      50,
      { status: 'WITHDRAWN', resolvedAt: NOW },
      tx,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RETURN_WITHDRAWN',
        reason: expect.stringContaining('A5'), // BR-G05
      }),
      tx,
    );
    expect(returns.updateLineReturned).not.toHaveBeenCalled();
    expect(sessions.bumpLineVersion).not.toHaveBeenCalled();
    expect(out).toMatchObject({ id: 50, status: 'WITHDRAWN', sessionId: 1 });
  });

  it('quầy bia vừa xác nhận trước: 409 RETURN_NOT_PENDING', async () => {
    const { service, returns } = setup();
    returns.resolve.mockResolvedValue(0);
    const err = await service.withdraw(user(), 50).catch((e: unknown) => e);
    expect(codeOf(err)).toBe('RETURN_NOT_PENDING');
  });
});

describe('ReturnRequestService.hasPending (UC-E01 A5, cho payment)', () => {
  it('đếm yêu cầu chờ của phiên', async () => {
    const { service, returns } = setup();
    expect(await service.hasPending(1)).toBe(false);
    returns.countPendingForSession.mockResolvedValue(2);
    expect(await service.hasPending(1, tx as never)).toBe(true);
    expect(returns.countPendingForSession).toHaveBeenLastCalledWith(1, tx);
  });
});

describe('ReturnRequestService.needsCheck (BR-E02, cho payment)', () => {
  it('còn món tính tiền mà chưa kiểm: cần kiểm; đã kiểm hoặc không còn món tính tiền: không', async () => {
    const { service, returns, sessions } = setup();
    const coc = lockedLine({ id: 12, saleUnit: unitCoc });
    returns.findServedLines.mockResolvedValue([{ ...coc, returnRequests: [] }]);
    expect(await service.needsCheck(1)).toBe(true);
    sessions.findById.mockResolvedValue({ id: 1, itemsCheckedAt: NOW });
    expect(await service.needsCheck(1)).toBe(false);
    sessions.findById.mockResolvedValue({ id: 1, itemsCheckedAt: null });
    returns.findServedLines.mockResolvedValue([
      { ...coc, qtyWaived: 10, returnRequests: [] },
    ]);
    expect(await service.needsCheck(1)).toBe(false);
  });

  it('két trả hết chai mà còn chênh lệch giá thì vẫn phải kiểm (BR-E04)', async () => {
    const { service, returns } = setup();
    const ket = { ...lockedLine({ status: 'RETURNED', saleUnit: unitKet, qtyServed: 1, qtyReturned: 1, bottlesReturned: 20 }), returnRequests: [] };
    returns.findServedLines.mockResolvedValue([{ ...ket, unitPrice: 400_000 }]);
    expect(await service.needsCheck(1)).toBe(true);
    returns.findServedLines.mockResolvedValue([{ ...ket, unitPrice: 380_000 }]);
    expect(await service.needsCheck(1)).toBe(false);
  });
});

describe('ReturnRequestService.markChecked (BR-E02)', () => {
  it('thu ngân kiểm hộ: thiếu PIN thì 403, có PIN thì ghi quản ca duyệt (UC-G04, BR-G04)', async () => {
    const { service, sessions, audit, credentials } = setup();
    const cashier = user('THU_NGAN', 8);
    const e = await service.markChecked(cashier, 1).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(codeOf(e)).toBe('SUPERVISOR_REQUIRED');
    expect(sessions.markItemsChecked).not.toHaveBeenCalled();
    await service.markChecked(
      cashier,
      1,
      { supervisorId: 9, pin: '2468' },
      'pos',
    );
    expect(credentials.verifySupervisorPin).toHaveBeenCalledWith(
      9,
      '2468',
      'session:1',
      'pos',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ actorId: 8, approverId: 9 }),
      tx,
    );
  });

  it('món đã đổi sau khi đọc danh sách (nhận món mang nhầm): 409 LINES_CHANGED, không ghi', async () => {
    const { service, sessions } = setup();
    sessions.findByIdForUpdate.mockResolvedValue({
      id: 1,
      status: 'AWAITING_PAYMENT',
      lineVersion: 6,
    });
    const e = await service
      .markChecked(user(), 1, { lineVersion: 5 })
      .catch((x: unknown) => x);
    expect(codeOf(e)).toBe('LINES_CHANGED');
    expect(sessions.markItemsChecked).not.toHaveBeenCalled();
    await service.markChecked(user(), 1, { lineVersion: 6 });
    expect(sessions.markItemsChecked).toHaveBeenCalled();
  });

  it('dòng vừa miễn hết mà còn yêu cầu trả: vẫn hiện để rút, không kẹt giữa kiểm đồ và tạm tính', async () => {
    const { service, returns } = setup();
    returns.findServedLines.mockResolvedValue([
      {
        ...lockedLine({ qtyWaived: 10 }),
        returnRequests: [
          { id: 5, quantity: 1, createdAt: NOW, requestedBy: { fullName: 'PV' } },
        ],
      },
    ]);
    expect((await service.listReturnable(1)).map((l) => l.pending?.id)).toEqual([5]);
  });

  it('thu ngân kiểm hộ sai PIN: không ghi (BR-G03)', async () => {
    const { service, sessions, credentials } = setup();
    credentials.verifySupervisorPin.mockRejectedValue(new Error('sai PIN'));
    await expect(
      service.markChecked(user('THU_NGAN', 8), 1, {
        supervisorId: 9,
        pin: '0000',
      }),
    ).rejects.toThrow('sai PIN');
    expect(sessions.markItemsChecked).not.toHaveBeenCalled();
  });

  it('ghi người, giờ máy chủ và nhật ký, báo thu ngân sau commit', async () => {
    const { service, sessions, audit, gateway, events } = setup();
    await service.markChecked(user(), 1, undefined, 'may-1');
    expect(sessions.markItemsChecked).toHaveBeenCalledWith(1, 7, NOW, tx);
    expect(audit.record).toHaveBeenCalledWith(
      {
        action: 'ITEMS_CHECKED',
        actorId: 7,
        device: 'may-1',
        target: 'session:1',
      },
      tx,
    );
    expect(gateway.emitToRooms).toHaveBeenCalledWith(
      ['role:THU_NGAN', 'role:QUAN_CA'],
      'session.items_checked',
      { sessionId: 1 },
    );
    expect(events).toEqual(['commit', 'rooms']);
  });

  it.each(['SERVING', 'PAID', 'CLOSED'] as const)(
    'phiên %s: không ghi',
    async (status) => {
      const { service, sessions, gateway } = setup();
      sessions.findByIdForUpdate.mockResolvedValue({ id: 1, status });
      const e = await service.markChecked(user(), 1).catch((x: unknown) => x);
      expect(codeOf(e)).toBe('SESSION_NOT_AWAITING_PAYMENT');
      expect(sessions.markItemsChecked).not.toHaveBeenCalled();
      expect(gateway.emitToRooms).not.toHaveBeenCalled();
    },
  );

  it('còn món chưa phục vụ (BR-E01) hoặc đồ trả chờ quầy bia (A5): không ghi', async () => {
    const a = setup();
    a.sessions.findUnservedLines.mockResolvedValue([{ id: 3 }]);
    expect(
      codeOf(await a.service.markChecked(user(), 1).catch((x: unknown) => x)),
    ).toBe('UNSERVED_LINES');
    const b = setup();
    b.returns.countPendingForSession.mockResolvedValue(1);
    expect(
      codeOf(await b.service.markChecked(user(), 1).catch((x: unknown) => x)),
    ).toBe('RETURN_PENDING');
    expect(a.sessions.markItemsChecked).not.toHaveBeenCalled();
    expect(b.sessions.markItemsChecked).not.toHaveBeenCalled();
  });

  it('chưa nhận ca thì không ghi (BR-F01)', async () => {
    const { service, shift, sessions } = setup();
    shift.require.mockRejectedValue(new ForbiddenException());
    await expect(service.markChecked(user(), 1)).rejects.toThrow(
      ForbiddenException,
    );
    expect(sessions.markItemsChecked).not.toHaveBeenCalled();
  });
});
