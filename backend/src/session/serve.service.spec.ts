import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  type INestApplication,
  NotFoundException,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { AuthorizationModule } from '@nestjs/authorization';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { AuthUser } from '../auth/auth-user.js';
import type { CurrentShift } from '../common/current-shift.js';
import type { Role, SessionStatus } from '../generated/prisma/client.js';
import { ServeController } from './serve.controller.js';
import { ServeService } from './serve.service.js';
import { ServiceLinePolicy } from './service-line.policy.js';
import type {
  LockedLine,
  ServiceLineRepository,
} from './service-line.repository.js';

// UC-C01 Phục vụ món: BR-C01, BR-C02, BR-E05, BR-F01, BR-G01; A1, A2, A5.

const user = (role: Role = 'PHUC_VU'): AuthUser => ({
  id: 7,
  username: 'u',
  fullName: 'U',
  role,
});
const tx = { tx: true };

const lockedLine = (
  p: Partial<LockedLine> = {},
  status: SessionStatus = 'SERVING',
) =>
  ({
    id: 11,
    orderId: 3,
    status: 'READY',
    qtyOrdered: 5,
    qtyPrepared: 5,
    qtyServed: 0,
    qtyCancelled: 0,
    version: 2,
    saleUnit: { name: 'cốc', menuItem: { name: 'Bia hơi', station: 'BAR' } },
    order: {
      id: 3,
      sessionId: 1,
      session: { id: 1, status, qrToken: 'qr-abc' },
    },
    ...p,
  }) as LockedLine;

function setup(opts: { line?: LockedLine | null } = {}) {
  const events: string[] = [];
  const prisma = {
    $transaction: vi.fn(async (fn: (t: unknown) => Promise<unknown>) => {
      const out = await fn(tx);
      events.push('commit');
      return out;
    }),
  };
  const lines = {
    findServeLines: vi.fn(),
    updateQuantities: vi.fn().mockResolvedValue(1),
  };
  // OrderRepository.findLineWithOrderForUpdate, SessionRepository.bumpLineVersion của TV3.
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
  const gateway = {
    emitToRoom: vi.fn(() => void events.push('emit')),
    notifyStation: vi.fn(() => void events.push('station')),
    notifyQr: vi.fn(() => void events.push('qr')),
  };
  const shift = {
    require: vi.fn().mockResolvedValue({ id: 1, staffId: 7, supervisorId: 9 }),
  };
  const service = new ServeService(
    prisma as never,
    lines as unknown as ServiceLineRepository,
    orders as never,
    sessions as never,
    gateway as never,
    shift as unknown as CurrentShift,
  );
  return { service, lines, orders, sessions, gateway, shift, events };
}

describe('ServeService.serve (UC-C01)', () => {
  it('phục vụ một phần (A1): ghi số, giữ trạng thái, tăng lineVersion (BR-E05)', async () => {
    const { service, lines, sessions } = setup();
    const view = await service.serve(user(), 11, { quantity: 2, version: 2 });
    expect(lines.updateQuantities).toHaveBeenCalledWith(
      11,
      2,
      { qtyServed: 2, status: 'READY' },
      tx,
    );
    expect(sessions.bumpLineVersion).toHaveBeenCalledWith(1, tx);
    expect(view).toMatchObject({
      lineId: 11,
      menuItemName: 'Bia hơi',
      saleUnitName: 'cốc',
      status: 'READY',
      qtyServed: 2,
      qtyServable: 3,
      version: 3,
    });
  });

  it('phục vụ đủ số còn hiệu lực: SERVED (BR-C02)', async () => {
    const { service, lines } = setup();
    const view = await service.serve(user(), 11, { quantity: 5, version: 2 });
    expect(lines.updateQuantities).toHaveBeenCalledWith(
      11,
      2,
      { qtyServed: 5, status: 'SERVED' },
      tx,
    );
    expect(view).toMatchObject({ status: 'SERVED', qtyServable: 0 });
  });

  it('phục vụ vượt số đã chuẩn bị (A2): 400, không ghi (BR-C01)', async () => {
    const { service, lines, sessions, gateway } = setup({
      line: lockedLine({ status: 'IN_PROGRESS', qtyPrepared: 2 }),
    });
    await expect(
      service.serve(user(), 11, { quantity: 3, version: 2 }),
    ).rejects.toThrow(BadRequestException);
    expect(lines.updateQuantities).not.toHaveBeenCalled();
    expect(sessions.bumpLineVersion).not.toHaveBeenCalled();
    expect(gateway.emitToRoom).not.toHaveBeenCalled();
  });

  it('sai version (A5): 409 LINE_CHANGED, không ghi', async () => {
    const { service, lines } = setup();
    const err = await service
      .serve(user(), 11, { quantity: 1, version: 1 })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect((err as ConflictException).getResponse()).toMatchObject({
      code: 'LINE_CHANGED',
    });
    expect(lines.updateQuantities).not.toHaveBeenCalled();
  });

  it('updateQuantities trả 0 dòng (A5): 409 LINE_CHANGED, không tăng lineVersion', async () => {
    const { service, lines, sessions, gateway } = setup();
    lines.updateQuantities.mockResolvedValue(0);
    await expect(
      service.serve(user(), 11, { quantity: 1, version: 2 }),
    ).rejects.toThrow(ConflictException);
    expect(sessions.bumpLineVersion).not.toHaveBeenCalled();
    expect(gateway.emitToRoom).not.toHaveBeenCalled();
  });

  it('không thấy dòng: 404', async () => {
    const { service } = setup({ line: null });
    await expect(
      service.serve(user(), 99, { quantity: 1, version: 0 }),
    ).rejects.toThrow(NotFoundException);
  });

  it.each(['PAID', 'CLOSED'] as const)(
    'phiên %s: 409, không ghi',
    async (status) => {
      const { service, lines } = setup({ line: lockedLine({}, status) });
      await expect(
        service.serve(user(), 11, { quantity: 1, version: 2 }),
      ).rejects.toThrow(ConflictException);
      expect(lines.updateQuantities).not.toHaveBeenCalled();
    },
  );

  it('phiên Chờ thanh toán vẫn phục vụ được', async () => {
    const { service } = setup({ line: lockedLine({}, 'AWAITING_PAYMENT') });
    await expect(
      service.serve(user(), 11, { quantity: 1, version: 2 }),
    ).resolves.toMatchObject({ qtyServed: 1 });
  });

  it('phát realtime sau commit: phòng phiên, bếp/quầy (BR-B08) và trang QR (BR-B12)', async () => {
    const { service, gateway, events } = setup();
    await service.serve(user(), 11, { quantity: 2, version: 2 });
    expect(events).toEqual(['commit', 'emit', 'station', 'qr']);
    expect(gateway.emitToRoom).toHaveBeenCalledWith(
      'session:1',
      'line.served',
      expect.objectContaining({ lineId: 11, qtyServed: 2 }),
    );
    expect(gateway.notifyStation).toHaveBeenCalledWith('BAR', 'line.served', { lineId: 11 });
    expect(gateway.notifyQr).toHaveBeenCalledWith(
      'qr-abc',
      'line.status_changed',
      {
        lineId: 11,
        status: 'READY',
        qtyServed: 2,
      },
    );
  });

  it('chưa nhận ca: 403, không khóa dòng (BR-F01)', async () => {
    const { service, orders, shift } = setup();
    shift.require.mockRejectedValue(new ForbiddenException('Bạn chưa nhận ca'));
    await expect(
      service.serve(user(), 11, { quantity: 1, version: 2 }),
    ).rejects.toThrow(ForbiddenException);
    expect(shift.require).toHaveBeenCalledWith(7, tx);
    expect(orders.findLineWithOrderForUpdate).not.toHaveBeenCalled();
  });
});

describe('ServeService.listServable (UC-C01 bước 3–6)', () => {
  it('trả ServeLineView với qtyServable', async () => {
    const { service, lines } = setup();
    lines.findServeLines.mockResolvedValue([
      lockedLine({ qtyPrepared: 3, qtyServed: 1 }),
    ]);
    await expect(service.listServable(1)).resolves.toEqual([
      expect.objectContaining({ lineId: 11, qtyServable: 2, version: 2 }),
    ]);
    expect(lines.findServeLines).toHaveBeenCalledWith(1);
  });
});

// Kiểm quyền qua guard thật của @nestjs/authorization trên ServeController (BR-G01).
describe('ServeController: phân quyền (BR-G01)', () => {
  let app: INestApplication;
  let current: AuthUser;
  const serveService = {
    serve: vi.fn().mockResolvedValue({ lineId: 11 }),
    listServable: vi.fn().mockResolvedValue([]),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuthorizationModule.forRoot()],
      controllers: [ServeController],
      providers: [
        ServiceLinePolicy,
        { provide: ServeService, useValue: serveService },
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

  it.each(['BEP', 'QUAY_BIA'] as const)(
    '%s phục vụ món: 403, không gọi service',
    async (role) => {
      current = user(role);
      await request(app.getHttpServer())
        .post('/order-lines/11/serve')
        .send({ quantity: 1, version: 0 })
        .expect(403);
      await request(app.getHttpServer())
        .get('/sessions/1/serve-lines')
        .expect(403);
      expect(serveService.serve).not.toHaveBeenCalled();
      expect(serveService.listServable).not.toHaveBeenCalled();
    },
  );

  it.each(['PHUC_VU', 'QUAN_CA'] as const)(
    '%s phục vụ món: qua',
    async (role) => {
      current = user(role);
      await request(app.getHttpServer())
        .post('/order-lines/11/serve')
        .send({ quantity: 1, version: 0 })
        .expect(200);
      // @CurrentUser() do @nestjs/authentication cung cấp, không nạp ở đây; chỉ kiểm tham số còn lại.
      expect(serveService.serve.mock.calls[0].slice(1)).toEqual([
        11,
        { quantity: 1, version: 0 },
      ]);
    },
  );

  it('số lượng 0: 400 từ schema, không gọi service', async () => {
    current = user('PHUC_VU');
    await request(app.getHttpServer())
      .post('/order-lines/11/serve')
      .send({ quantity: 0, version: 0 })
      .expect(400);
    expect(serveService.serve).not.toHaveBeenCalled();
  });
});
