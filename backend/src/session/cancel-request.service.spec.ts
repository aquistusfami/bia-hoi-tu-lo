import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  type INestApplication,
  NotFoundException,
  StandardSchemaValidationPipe,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthorizationModule } from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { AuthUser } from '../auth/auth-user.js';
import { DispatchPolicy } from '../dispatch/dispatch.policy.js';
import type {
  CancelRequestStatus,
  OrderLineStatus,
  PrepStation,
  Role,
  SessionStatus,
} from '../generated/prisma/client.js';
import { CancelRequestController } from './cancel-request.controller.js';
import type { CancelRequestRow } from './cancel-request.repository.js';
import { createCancelSchema } from './cancel-request.schemas.js';
import { CancelRequestService } from './cancel-request.service.js';
import { ServiceLinePolicy } from './service-line.policy.js';
import type { LockedLine } from './service-line.repository.js';

// UC-C02: BR-C04, BR-C06, BR-C07, BR-C10, BR-E05, BR-E08, BR-F01, BR-G01, BR-G04, BR-G05; A1–A5, A7.

const user = (role: Role = 'PHUC_VU', id = 7): AuthUser => ({
  id,
  username: 'u',
  fullName: 'U',
  role,
});
const tx = { tx: true };
const NOW = new Date('2026-12-11T05:00:00Z');

interface LineOpts {
  status?: OrderLineStatus;
  qtyOrdered?: number;
  qtyPrepared?: number;
  qtyServed?: number;
  qtyCancelled?: number;
  qtyReturned?: number;
  qtyWaived?: number;
  version?: number;
  session?: SessionStatus;
  station?: PrepStation;
}

const lockedLine = (o: LineOpts = {}) =>
  ({
    id: 11,
    orderId: 3,
    status: o.status ?? 'SENT',
    qtyOrdered: o.qtyOrdered ?? 2,
    qtyPrepared: o.qtyPrepared ?? 0,
    qtyServed: o.qtyServed ?? 0,
    qtyCancelled: o.qtyCancelled ?? 0,
    qtyReturned: o.qtyReturned ?? 0,
    qtyWaived: o.qtyWaived ?? 0,
    version: o.version ?? 4,
    saleUnit: {
      name: 'đĩa',
      menuItem: {
        id: 5,
        name: 'Nem chua rán',
        station: o.station ?? 'KITCHEN',
      },
    },
    order: {
      id: 3,
      sessionId: 1,
      session: {
        id: 1,
        status: o.session ?? 'SERVING',
        qrToken: 'qr-abc',
        assignedStaffId: 7,
        tables: [],
      },
    },
  }) as unknown as LockedLine;

const row = (
  p: {
    id?: number;
    status?: CancelRequestStatus;
    quantity?: number;
    stoppableQty?: number | null;
  } = {},
  station: PrepStation = 'KITCHEN',
) =>
  ({
    id: p.id ?? 21,
    orderLineId: 11,
    quantity: p.quantity ?? 2,
    reason: 'Khách đổi ý',
    status: p.status ?? 'PENDING',
    stoppableQty: p.stoppableQty === undefined ? null : p.stoppableQty,
    requestedById: 7,
    confirmedById: null,
    approvedById: null,
    createdAt: NOW,
    resolvedAt: null,
    requestedBy: { id: 7, fullName: 'Phục vụ 01' },
    orderLine: {
      id: 11,
      status: 'SENT',
      qtyOrdered: 2,
      qtyCancelled: 0,
      note: null,
      saleUnit: { name: 'đĩa', menuItem: { name: 'Nem chua rán', station } },
      order: {
        sessionId: 1,
        session: { tables: [{ table: { code: 'A01' } }] },
      },
    },
  }) as unknown as CancelRequestRow;

const createInput = (quantity: number, version = 4) => ({
  quantity,
  version,
  reason: 'Khách đổi ý' as const,
  reasonText: 'Khách đổi ý',
});

function setup(
  opts: { line?: LockedLine | null; request?: CancelRequestRow | null } = {},
) {
  const events: string[] = [];
  let current = opts.request === undefined ? row() : opts.request;
  let nextId = 21;
  const prisma = {
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => {
      const out = await fn(tx);
      events.push('commit');
      return out;
    }),
  };
  const requests = {
    create: vi.fn(
      async (data: { status: CancelRequestStatus; quantity: number }) =>
        row({ id: nextId++, status: data.status, quantity: data.quantity }),
    ),
    findById: vi.fn(async () => current),
    findByIdForUpdate: vi.fn(async () => current),
    countOpenForLine: vi.fn().mockResolvedValue(0),
    countUnansweredForLine: vi.fn().mockResolvedValue(0),
    updateIfStatus: vi.fn(
      async (
        _id: number,
        _from: CancelRequestStatus,
        data: Partial<CancelRequestRow>,
      ) => {
        if (current) current = { ...current, ...data } as CancelRequestRow;
        return 1;
      },
    ),
    findBySession: vi.fn().mockResolvedValue([]),
    findPendingForStation: vi.fn().mockResolvedValue([]),
  };
  const lines = { updateCounts: vi.fn().mockResolvedValue(1) };
  const orders = {
    findLineWithOrder: vi.fn().mockResolvedValue({ order: { sessionId: 1 } }),
    findLineWithOrderForUpdate: vi
      .fn()
      .mockResolvedValue(opts.line === undefined ? lockedLine() : opts.line),
  };
  const sessions = {
    findByIdForUpdate: vi.fn(),
    bumpLineVersion: vi.fn().mockResolvedValue(undefined),
  };
  const guard = { lockedLineIds: vi.fn().mockResolvedValue([]) };
  const credentials = {
    verifySupervisorPin: vi.fn().mockResolvedValue({ id: 9, role: 'QUAN_CA' }),
  };
  const audit = { record: vi.fn().mockResolvedValue(undefined) };
  const clock = { now: () => NOW };
  const bus = { publish: vi.fn(() => void events.push('publish')) };
  const gateway = {
    emitToRoom: vi.fn(() => void events.push('emit')),
    notifyStation: vi.fn(),
    notifyUser: vi.fn(),
    notifyRole: vi.fn(),
    notifyQr: vi.fn(),
  };
  const shift = { require: vi.fn().mockResolvedValue({ id: 1, staffId: 7 }) };
  const service = new CancelRequestService(
    prisma as never,
    requests as never,
    lines as never,
    orders as never,
    sessions as never,
    guard as never,
    credentials as never,
    audit as never,
    clock as never,
    bus as never,
    gateway as never,
    shift as never,
  );
  const actions = () =>
    audit.record.mock.calls.map((c) => (c[0] as { action: string }).action);
  return {
    service,
    requests,
    lines,
    orders,
    sessions,
    guard,
    credentials,
    audit,
    bus,
    gateway,
    shift,
    events,
    actions,
  };
}

const codeOf = (e: unknown) =>
  ((e as ConflictException).getResponse() as { code: string }).code;

describe('CancelRequestService.create (bước 1–4, BR-C04)', () => {
  it('Đã gửi: một yêu cầu Chờ xác nhận, ghi nhật ký, báo bếp sau commit', async () => {
    const { service, requests, actions, gateway, bus, events, lines } = setup();
    const views = await service.create(user(), 11, createInput(2), 'dev');
    expect(requests.create).toHaveBeenCalledTimes(1);
    expect(requests.create.mock.calls[0][0]).toMatchObject({
      orderLineId: 11,
      quantity: 2,
      status: 'PENDING',
      reason: 'Khách đổi ý',
      requestedById: 7,
    });
    expect(views).toEqual([
      expect.objectContaining({
        status: 'PENDING',
        tables: ['A01'],
        station: 'KITCHEN',
      }),
    ]);
    expect(actions()).toEqual(['CANCEL_REQUESTED']);
    expect(lines.updateCounts).not.toHaveBeenCalled(); // chưa hủy gì cho tới khi bếp xác nhận
    expect(events[0]).toBe('commit');
    expect(gateway.notifyStation).toHaveBeenCalledWith(
      'KITCHEN',
      'cancel.requested',
      views[0],
    );
    expect(bus.publish).toHaveBeenCalledWith(
      'cancel.requested',
      expect.objectContaining({
        cancelRequestId: 21,
        station: 'KITCHEN',
        quantity: 2,
      }),
    );
  });

  it('Sẵn sàng (A4): Chờ quản ca duyệt, báo quản ca, không báo bếp', async () => {
    const { service, requests, gateway } = setup({
      line: lockedLine({ status: 'READY', qtyPrepared: 2 }),
    });
    await service.create(user(), 11, createInput(1));
    expect(requests.create.mock.calls[0][0]).toMatchObject({
      status: 'AWAITING_APPROVAL',
      quantity: 1,
    });
    expect(gateway.notifyStation).not.toHaveBeenCalled();
    expect(gateway.notifyRole).toHaveBeenCalledWith(
      'QUAN_CA',
      'cancel.awaiting_approval',
      expect.anything(),
    );
  });

  it('dòng nhiều phần: tách hai yêu cầu (mục 4.2)', async () => {
    const { service, requests, actions } = setup({
      line: lockedLine({
        status: 'IN_PROGRESS',
        qtyOrdered: 3,
        qtyPrepared: 1,
      }),
    });
    const views = await service.create(user(), 11, createInput(3));
    expect(
      requests.create.mock.calls.map((c) => [c[0].status, c[0].quantity]),
    ).toEqual([
      ['PENDING', 2],
      ['AWAITING_APPROVAL', 1],
    ]);
    expect(views).toHaveLength(2);
    expect(actions()).toEqual(['CANCEL_REQUESTED', 'CANCEL_REQUESTED']);
  });

  it('dòng Chưa gửi (A1): 400 LINE_NOT_SENT', async () => {
    const { service, requests } = setup({
      line: lockedLine({ status: 'NOT_SENT' }),
    });
    const err = await service
      .create(user(), 11, createInput(1))
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(codeOf(err)).toBe('LINE_NOT_SENT');
    expect(requests.create).not.toHaveBeenCalled();
  });

  it('sai version: 409 LINE_CHANGED', async () => {
    const { service } = setup();
    expect(
      codeOf(
        await service
          .create(user(), 11, createInput(1, 3))
          .catch((e: unknown) => e),
      ),
    ).toBe('LINE_CHANGED');
  });

  it('dòng đã thu tiền (BR-E08): 409 LINE_BILLED', async () => {
    const { service, guard } = setup();
    guard.lockedLineIds.mockResolvedValue([11]);
    expect(
      codeOf(
        await service
          .create(user(), 11, createInput(1))
          .catch((e: unknown) => e),
      ),
    ).toBe('LINE_BILLED');
  });

  it('đang có yêu cầu mở: 409 CANCEL_PENDING', async () => {
    const { service, requests } = setup();
    requests.countOpenForLine.mockResolvedValue(1);
    expect(
      codeOf(
        await service
          .create(user(), 11, createInput(1))
          .catch((e: unknown) => e),
      ),
    ).toBe('CANCEL_PENDING');
  });

  it('vượt số còn hủy được: 400 INVALID_CANCEL_QUANTITY, không ghi, không phát', async () => {
    const { service, requests, gateway } = setup({
      line: lockedLine({ status: 'READY', qtyPrepared: 2, qtyServed: 1 }),
    });
    const err = await service
      .create(user(), 11, createInput(2))
      .catch((e: unknown) => e);
    expect(codeOf(err)).toBe('INVALID_CANCEL_QUANTITY');
    expect(requests.create).not.toHaveBeenCalled();
    expect(gateway.emitToRoom).not.toHaveBeenCalled();
  });

  it('phiên đã đóng: 409 SESSION_NOT_OPEN', async () => {
    const { service } = setup({ line: lockedLine({ session: 'CLOSED' }) });
    expect(
      codeOf(
        await service
          .create(user(), 11, createInput(1))
          .catch((e: unknown) => e),
      ),
    ).toBe('SESSION_NOT_OPEN');
  });

  it('chưa nhận ca (BR-F01): 403, không khóa dòng', async () => {
    const { service, shift, orders } = setup();
    shift.require.mockRejectedValue(new ForbiddenException('Bạn chưa nhận ca'));
    await expect(service.create(user(), 11, createInput(1))).rejects.toThrow(
      ForbiddenException,
    );
    expect(orders.findLineWithOrderForUpdate).not.toHaveBeenCalled();
  });

  it('không thấy dòng: 404', async () => {
    const { service } = setup({ line: null });
    await expect(service.create(user(), 99, createInput(1))).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('CancelRequestService.respondAsStation (bước 5, A2, A3, A5)', () => {
  const inProgress = () => lockedLine({ status: 'IN_PROGRESS', qtyOrdered: 2 });

  it('dừng được hết: hủy, Chấp nhận, CANCEL_CONFIRMED, tăng lineVersion (BR-E05)', async () => {
    const { service, lines, sessions, requests, actions, gateway } = setup({
      line: inProgress(),
    });
    const view = await service.respondAsStation(user('BEP', 8), 21, {
      stoppableQty: 2,
      finished: false,
    });
    expect(lines.updateCounts).toHaveBeenCalledWith(
      11,
      4,
      { qtyCancelled: 2, status: 'CANCELLED' },
      tx,
    );
    expect(sessions.bumpLineVersion).toHaveBeenCalledWith(1, tx);
    expect(requests.updateIfStatus).toHaveBeenCalledWith(
      21,
      'PENDING',
      {
        status: 'ACCEPTED',
        stoppableQty: 2,
        confirmedById: 8,
        resolvedAt: NOW,
      },
      tx,
    );
    expect(view.status).toBe('ACCEPTED');
    expect(actions()).toEqual(['CANCEL_CONFIRMED']);
    expect(gateway.notifyUser).toHaveBeenCalledWith(7, 'cancel.resolved', view);
    expect(gateway.notifyQr).toHaveBeenCalledWith(
      'qr-abc',
      'line.status_changed',
      {
        lineId: 11,
        status: 'CANCELLED',
        qtyServed: 0,
      },
    );
  });

  it('dừng được một phần (A3): hủy phần đó, giữ Chờ xác nhận chờ khách', async () => {
    const { service, lines, requests } = setup({ line: inProgress() });
    const view = await service.respondAsStation(user('BEP', 8), 21, {
      stoppableQty: 1,
      finished: false,
    });
    expect(lines.updateCounts).toHaveBeenCalledWith(
      11,
      4,
      { qtyCancelled: 1, status: 'IN_PROGRESS' },
      tx,
    );
    expect(requests.updateIfStatus.mock.calls[0][2]).toEqual({
      status: 'PENDING',
      stoppableQty: 1,
      confirmedById: 8,
    });
    expect(view).toMatchObject({ status: 'PENDING', stoppableQty: 1 });
  });

  it('không dừng được (A3): không hủy gì, không ghi nhật ký hủy', async () => {
    const { service, lines, actions, sessions } = setup({ line: inProgress() });
    await service.respondAsStation(user('BEP', 8), 21, {
      stoppableQty: 0,
      finished: false,
    });
    expect(lines.updateCounts).not.toHaveBeenCalled();
    expect(sessions.bumpLineVersion).not.toHaveBeenCalled();
    expect(actions()).toEqual([]);
  });

  it('vừa làm xong (A5): Chờ quản ca duyệt, CANCEL_ESCALATED, báo quản ca', async () => {
    const { service, requests, actions, gateway } = setup({
      line: inProgress(),
    });
    const view = await service.respondAsStation(user('BEP', 8), 21, {
      stoppableQty: 0,
      finished: true,
    });
    expect(requests.updateIfStatus.mock.calls[0][2]).toMatchObject({
      status: 'AWAITING_APPROVAL',
    });
    expect(view.status).toBe('AWAITING_APPROVAL');
    expect(actions()).toEqual(['CANCEL_ESCALATED']);
    expect(gateway.notifyRole).toHaveBeenCalledWith(
      'QUAN_CA',
      'cancel.awaiting_approval',
      view,
    );
  });

  it('quầy bia trả lời món của bếp (BR-G01): 403', async () => {
    const { service, orders } = setup({ line: inProgress() });
    await expect(
      service.respondAsStation(user('QUAY_BIA', 8), 21, {
        stoppableQty: 1,
        finished: false,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(orders.findLineWithOrderForUpdate).not.toHaveBeenCalled();
  });

  it('yêu cầu đã trả lời: 409 CANCEL_STATE_CHANGED', async () => {
    const { service } = setup({
      line: inProgress(),
      request: row({ stoppableQty: 1 }),
    });
    expect(
      codeOf(
        await service
          .respondAsStation(user('BEP', 8), 21, {
            stoppableQty: 1,
            finished: false,
          })
          .catch((e: unknown) => e),
      ),
    ).toBe('CANCEL_STATE_CHANGED');
  });

  it('dừng quá phần chưa làm: 400 INVALID_STOPPABLE_QTY', async () => {
    const { service } = setup({
      line: lockedLine({ status: 'IN_PROGRESS', qtyPrepared: 1 }),
    });
    expect(
      codeOf(
        await service
          .respondAsStation(user('BEP', 8), 21, {
            stoppableQty: 2,
            finished: false,
          })
          .catch((e: unknown) => e),
      ),
    ).toBe('INVALID_STOPPABLE_QTY');
  });

  it('không thấy yêu cầu: 404', async () => {
    const { service } = setup({ request: null });
    await expect(
      service.respondAsStation(user('BEP', 8), 99, {
        stoppableQty: 0,
        finished: false,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('CancelRequestService.decide (A3.1, A3.2)', () => {
  const waiting = () => row({ stoppableQty: 1 });

  it('khách giữ món: Từ chối, CANCEL_KEPT', async () => {
    const { service, requests, actions } = setup({ request: waiting() });
    const view = await service.decide(user(), 21, { keep: true });
    expect(requests.updateIfStatus.mock.calls[0][2]).toEqual({
      status: 'REJECTED',
      resolvedAt: NOW,
    });
    expect(view.status).toBe('REJECTED');
    expect(actions()).toEqual(['CANCEL_KEPT']);
  });

  it('khách vẫn hủy: Chờ quản ca duyệt, CANCEL_ESCALATED', async () => {
    const { service, actions } = setup({ request: waiting() });
    const view = await service.decide(user(), 21, { keep: false });
    expect(view.status).toBe('AWAITING_APPROVAL');
    expect(actions()).toEqual(['CANCEL_ESCALATED']);
  });

  it('bếp chưa trả lời: 409 CANCEL_STATE_CHANGED', async () => {
    const { service } = setup();
    expect(
      codeOf(
        await service
          .decide(user(), 21, { keep: true })
          .catch((e: unknown) => e),
      ),
    ).toBe('CANCEL_STATE_CHANGED');
  });
});

describe('CancelRequestService.approve (A3.2, A4, A5, UC-G04)', () => {
  const approval = (approved: boolean) => ({
    supervisorId: 9,
    pin: '2468',
    approved,
  });
  const ready = () => lockedLine({ status: 'READY', qtyPrepared: 2 });

  it('duyệt: hủy phần còn lại, Đã duyệt, nhật ký ghi riêng người duyệt (BR-G04)', async () => {
    const { service, credentials, lines, requests, audit } = setup({
      line: ready(),
      request: row({ status: 'AWAITING_APPROVAL', quantity: 2 }),
    });
    const view = await service.approve(user(), 21, approval(true), 'dev');
    expect(credentials.verifySupervisorPin).toHaveBeenCalledWith(
      9,
      '2468',
      'cancel_request:21',
      'dev',
    );
    expect(lines.updateCounts).toHaveBeenCalledWith(
      11,
      4,
      { qtyCancelled: 2, status: 'CANCELLED' },
      tx,
    );
    expect(requests.updateIfStatus.mock.calls[0][2]).toEqual({
      status: 'APPROVED',
      approvedById: 9,
      resolvedAt: NOW,
    });
    expect(view.status).toBe('APPROVED');
    expect(audit.record.mock.calls[0][0]).toMatchObject({
      action: 'CANCEL_APPROVED',
      actorId: 7,
      approverId: 9,
      after: expect.objectContaining({ qtyCancelled: 2, quantity: 2 }),
    });
  });

  it('duyệt sau khi bếp đã dừng được một phần: chỉ hủy phần còn lại', async () => {
    const { service, lines } = setup({
      line: lockedLine({
        status: 'IN_PROGRESS',
        qtyOrdered: 3,
        qtyPrepared: 2,
        qtyCancelled: 1,
      }),
      request: row({
        status: 'AWAITING_APPROVAL',
        quantity: 3,
        stoppableQty: 1,
      }),
    });
    await service.approve(user(), 21, approval(true));
    expect(lines.updateCounts).toHaveBeenCalledWith(
      11,
      4,
      { qtyCancelled: 3, status: 'CANCELLED' },
      tx,
    );
  });

  it('BR-C04: bếp chưa trả lời phần chưa làm của cùng món: 409 STATION_NOT_ANSWERED, không hủy', async () => {
    const { service, requests, lines } = setup({
      line: lockedLine({ status: 'IN_PROGRESS', qtyOrdered: 4, qtyPrepared: 2 }),
      request: row({ status: 'AWAITING_APPROVAL', quantity: 2 }),
    });
    requests.countUnansweredForLine.mockResolvedValue(1);
    expect(
      codeOf(await service.approve(user(), 21, approval(true)).catch((e: unknown) => e)),
    ).toBe('STATION_NOT_ANSWERED');
    expect(lines.updateCounts).not.toHaveBeenCalled();
    // Không duyệt thì không đổi số lượng nên không phải chờ.
    await service.approve(user(), 21, approval(false));
    expect(requests.updateIfStatus).toHaveBeenCalled();
  });

  it('không duyệt: Không duyệt, dòng giữ nguyên, CANCEL_DENIED', async () => {
    const { service, lines, actions } = setup({
      line: ready(),
      request: row({ status: 'AWAITING_APPROVAL' }),
    });
    const view = await service.approve(user(), 21, approval(false));
    expect(lines.updateCounts).not.toHaveBeenCalled();
    expect(view.status).toBe('DENIED');
    expect(actions()).toEqual(['CANCEL_DENIED']);
  });

  it('chưa tới bước duyệt: 409, không kiểm PIN', async () => {
    const { service, credentials } = setup();
    expect(
      codeOf(
        await service
          .approve(user(), 21, approval(true))
          .catch((e: unknown) => e),
      ),
    ).toBe('CANCEL_STATE_CHANGED');
    expect(credentials.verifySupervisorPin).not.toHaveBeenCalled();
  });

  it('sai PIN: lỗi của CredentialsService, không mở giao dịch', async () => {
    const { service, credentials, orders } = setup({
      request: row({ status: 'AWAITING_APPROVAL' }),
    });
    credentials.verifySupervisorPin.mockRejectedValue(
      new UnauthorizedException('PIN không đúng'),
    );
    await expect(service.approve(user(), 21, approval(true))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(orders.findLineWithOrderForUpdate).not.toHaveBeenCalled();
  });

  it('món đã được phục vụ trong lúc chờ duyệt: 409 CANCEL_QTY_CHANGED', async () => {
    const { service, requests } = setup({
      line: lockedLine({ status: 'READY', qtyPrepared: 2, qtyServed: 1 }),
      request: row({ status: 'AWAITING_APPROVAL', quantity: 2 }),
    });
    expect(
      codeOf(
        await service
          .approve(user(), 21, approval(true))
          .catch((e: unknown) => e),
      ),
    ).toBe('CANCEL_QTY_CHANGED');
    expect(requests.updateIfStatus).not.toHaveBeenCalled();
  });
});

describe('CancelRequestService.waive (A7, A8, BR-C10)', () => {
  const served = () =>
    lockedLine({ status: 'SERVED', qtyPrepared: 2, qtyServed: 2 });
  const input = (quantity: number, version = 4) => ({
    quantity,
    version,
    reason: 'Lỗi chất lượng' as const,
    reasonText: 'Lỗi chất lượng: cháy',
    supervisorId: 9,
    pin: '2468',
  });

  it('miễn tiền: cộng số được miễn, tăng lineVersion, ITEM_WAIVED có người duyệt', async () => {
    const { service, lines, sessions, audit, gateway } = setup({
      line: served(),
    });
    const out = await service.waive(user(), 11, input(1));
    expect(lines.updateCounts).toHaveBeenCalledWith(
      11,
      4,
      { qtyWaived: 1 },
      tx,
    );
    expect(sessions.bumpLineVersion).toHaveBeenCalledWith(1, tx);
    expect(out).toEqual({ lineId: 11, sessionId: 1, qtyWaived: 1, version: 5 });
    expect(audit.record.mock.calls[0][0]).toMatchObject({
      action: 'ITEM_WAIVED',
      approverId: 9,
      reason: 'Lỗi chất lượng: cháy',
    });
    expect(gateway.emitToRoom).toHaveBeenCalledWith(
      'session:1',
      'line.waived',
      out,
    );
  });

  it('vượt phần đã phục vụ: 400 INVALID_WAIVE_QUANTITY', async () => {
    const { service, lines } = setup({ line: served() });
    expect(
      codeOf(
        await service.waive(user(), 11, input(3)).catch((e: unknown) => e),
      ),
    ).toBe('INVALID_WAIVE_QUANTITY');
    expect(lines.updateCounts).not.toHaveBeenCalled();
  });

  it('dòng đã thu tiền (BR-E08): 409 LINE_BILLED', async () => {
    const { service, guard } = setup({ line: served() });
    guard.lockedLineIds.mockResolvedValue([11]);
    expect(
      codeOf(
        await service.waive(user(), 11, input(1)).catch((e: unknown) => e),
      ),
    ).toBe('LINE_BILLED');
  });

  it('version cũ hoặc ghi 0 dòng: 409 LINE_CHANGED', async () => {
    const { service, lines } = setup({ line: served() });
    expect(
      codeOf(
        await service.waive(user(), 11, input(1, 3)).catch((e: unknown) => e),
      ),
    ).toBe('LINE_CHANGED');
    lines.updateCounts.mockResolvedValue(0);
    expect(
      codeOf(
        await service.waive(user(), 11, input(1)).catch((e: unknown) => e),
      ),
    ).toBe('LINE_CHANGED');
  });
});

describe('createCancelSchema (BR-C06)', () => {
  it('lý do "Khác" phải có ghi chú; có thì lưu "Khác: <ghi chú>"', () => {
    expect(
      createCancelSchema.safeParse({ quantity: 1, version: 0, reason: 'Khác' })
        .success,
    ).toBe(false);
    expect(
      createCancelSchema.safeParse({
        quantity: 1,
        version: 0,
        reason: 'Khác',
        note: '  ',
      }).success,
    ).toBe(false);
    expect(
      createCancelSchema.parse({
        quantity: 1,
        version: 0,
        reason: 'Khác',
        note: 'khách vội',
      }).reasonText,
    ).toBe('Khác: khách vội');
  });

  it('lý do ngoài danh sách: lỗi', () => {
    expect(
      createCancelSchema.safeParse({ quantity: 1, version: 0, reason: 'tùy ý' })
        .success,
    ).toBe(false);
  });
});

// Kiểm quyền qua guard thật của @nestjs/authorization (BR-G01, ma trận nhóm G).
describe('CancelRequestController: phân quyền (BR-G01)', () => {
  let app: INestApplication;
  let current: AuthUser;
  const cancels = {
    create: vi.fn().mockResolvedValue([]),
    decide: vi.fn().mockResolvedValue({}),
    approve: vi.fn().mockResolvedValue({}),
    waive: vi.fn().mockResolvedValue({}),
    listBySession: vi.fn().mockResolvedValue([]),
    findPendingForStation: vi.fn().mockResolvedValue([]),
    respondAsStation: vi.fn().mockResolvedValue({}),
  };
  const body = { quantity: 1, version: 0, reason: 'Hết món' };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      controllers: [CancelRequestController],
      providers: [
        ServiceLinePolicy,
        DispatchPolicy,
        { provide: CancelRequestService, useValue: cancels },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use((req: { user?: AuthUser }, _res: unknown, next: () => void) => {
      req.user = current;
      next();
    });
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterAll(() => app.close());
  beforeEach(() => vi.clearAllMocks());

  it.each(['PHUC_VU', 'THU_NGAN', 'QUAN_CA'] as const)(
    '%s gửi yêu cầu hủy: qua, reason đã ghép',
    async (role) => {
      current = user(role);
      await request(app.getHttpServer())
        .post('/order-lines/11/cancel-requests')
        .send(body)
        .expect(201);
      expect(cancels.create.mock.calls[0].slice(1, 3)).toEqual([
        11,
        { ...body, reasonText: 'Hết món' },
      ]);
    },
  );

  it.each(['BEP', 'QUAY_BIA'] as const)(
    '%s gửi yêu cầu hủy, miễn tiền: 403',
    async (role) => {
      current = user(role);
      await request(app.getHttpServer())
        .post('/order-lines/11/cancel-requests')
        .send(body)
        .expect(403);
      await request(app.getHttpServer())
        .post('/order-lines/11/waive')
        .send({ ...body, supervisorId: 9, pin: '2468' })
        .expect(403);
      expect(cancels.create).not.toHaveBeenCalled();
      expect(cancels.waive).not.toHaveBeenCalled();
    },
  );

  it.each(['BEP', 'QUAY_BIA', 'QUAN_CA'] as const)(
    '%s trả lời yêu cầu hủy: qua',
    async (role) => {
      current = user(role);
      await request(app.getHttpServer())
        .post('/cancel-requests/21/station-response')
        .send({ stoppableQty: 1 })
        .expect(200);
      expect(cancels.respondAsStation.mock.calls[0].slice(1, 3)).toEqual([
        21,
        { stoppableQty: 1, finished: false },
      ]);
    },
  );

  it.each(['PHUC_VU', 'THU_NGAN'] as const)(
    '%s trả lời thay bếp/quầy: 403',
    async (role) => {
      current = user(role);
      await request(app.getHttpServer())
        .post('/cancel-requests/21/station-response')
        .send({ stoppableQty: 1 })
        .expect(403);
      await request(app.getHttpServer())
        .get('/stations/kitchen/cancel-requests')
        .expect(403);
      expect(cancels.respondAsStation).not.toHaveBeenCalled();
    },
  );

  it('trạm không hợp lệ: 400', async () => {
    current = user('BEP');
    await request(app.getHttpServer())
      .get('/stations/kho/cancel-requests')
      .expect(400);
  });

  it('lý do "Khác" không ghi chú: 400 từ schema', async () => {
    current = user('PHUC_VU');
    await request(app.getHttpServer())
      .post('/order-lines/11/cancel-requests')
      .send({ ...body, reason: 'Khác' })
      .expect(400);
    expect(cancels.create).not.toHaveBeenCalled();
  });

  it('PIN sai định dạng: 400 từ schema', async () => {
    current = user('PHUC_VU');
    await request(app.getHttpServer())
      .post('/cancel-requests/21/approval')
      .send({ supervisorId: 9, pin: '12', approved: true })
      .expect(400);
    expect(cancels.approve).not.toHaveBeenCalled();
  });
});
