import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/common/prisma.service.js';

// Chỉ chạy trên CSDL mới do test/check-shift.sh tạo. Các bước nối tiếp dùng chung phiên bàn 1.
describe.runIf(process.env.TV1_ISOLATED === '1')('Ca và nhật ký trên dữ liệu mẫu', () => {
  it('27, 28, 31 – bàn giao, nhận việc dở và đối soát (BR-F03–08, BR-G01)', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    try {
      const db = app.get(PrismaService);
      const api = request(app.getHttpServer());
      async function login(username: string) {
        const { body } = await api.post('/api/auth/login').send({ username, password: process.env.SEED_PASSWORD }).expect(200);
        const auth = 'Bearer ' + body.accessToken;
        return {
          get: (path: string) => api.get('/api/' + path).set('Authorization', auth),
          post: (path: string, data = {}) =>
            api
              .post('/api/' + path)
              .set('Authorization', auth)
              .send(data),
        };
      }
      const [a, b, manager, cashier, kitchen] = await Promise.all(
        ['phucvu01', 'phucvu02', 'quanca01', 'thungan01', 'bep01'].map(login),
      );
      const receiver = await db.account.findUniqueOrThrow({ where: { username: 'phucvu02' } });
      const supervisor = await db.account.findUniqueOrThrow({ where: { username: 'quanca01' } });
      const cancel = async (status: 'SENT' | 'IN_PROGRESS') => {
        const line = await db.orderLine.findFirstOrThrow({ where: { status }, orderBy: { id: 'asc' } });
        const res = await a
          .post('order-lines/' + line.id + '/cancel-requests', { quantity: 1, version: line.version, reason: 'Hết món' })
          .expect(201);
        return res.body[0].id;
      };
      const id = await cancel('SENT');
      await kitchen.post('cancel-requests/' + id + '/station-response', { stoppableQty: 1 }).expect(200);
      const served = await db.orderLine.findFirstOrThrow({ where: { status: 'SERVED' }, orderBy: { id: 'asc' } });
      await a
        .post('order-lines/' + served.id + '/waive', {
          quantity: 1,
          version: served.version,
          reason: 'Lỗi chất lượng',
          supervisorId: supervisor.id,
          pin: process.env.SEED_PIN,
        })
        .expect(200);
      await cancel('IN_PROGRESS');
      const session = await db.serviceSession.findFirstOrThrow({ orderBy: { id: 'asc' } });
      const invoice = await db.invoice.create({
        data: { code: 'TV1', sessionId: session.id, basedOnLineVersion: session.lineVersion },
      });
      // BR-D01, BR-F02: khách chuyển sang khu khác thì người cũ vẫn phụ trách, biên bản và người nhận có cả phiên đó.
      const tables = await db.table.findMany({ where: { status: 'AVAILABLE' }, include: { area: true }, orderBy: { id: 'asc' } });
      const held = (await a.get('reservations/held-tables').expect(200)).body.map((h: { tableId: number }) => h.tableId);
      const free = tables.filter((t) => !held.includes(t.id));
      const from = free.find((t) => t.area.name === 'Tầng 1')!;
      const to = free.find((t) => t.area.name !== 'Tầng 1')!;
      const moved = (await a.post('sessions', { guestCount: 2, tableIds: [from.id] }).expect(201)).body;
      await a.post(`sessions/${moved.id}/transfer-table`, { fromTableId: from.id, toTableId: to.id, reason: 'CUSTOMER_CHANGED_MIND' }).expect(200);
      expect((await a.get('sessions/open').expect(200)).body.find((s: { id: number }) => s.id === moved.id)?.tables[0].code).toBe(to.code);
      const orders = () => db.order.findMany({ include: { lines: { orderBy: { id: 'asc' } } }, orderBy: { id: 'asc' } });
      const before = await orders();
      const { body: preview } = await a.get('shifts/current/handover-preview').expect(200);
      expect(preview.snapshot.sessions[0]).toMatchObject({ tables: ['1'], pendingCancelRequests: 1 });
      expect(preview.snapshot.sessions[0].lines.map((l: { status: string }) => l.status)).toEqual(
        expect.arrayContaining(['IN_PROGRESS', 'READY']),
      );
      expect(preview.snapshot.unpaidInvoices[0].id).toBe(invoice.id);
      expect(preview.snapshot.sessions.find((s: { id: number }) => s.id === moved.id)?.tables).toEqual([to.code]);
      const payload = { expectedPreviewHash: preview.previewHash };
      await a.post('shifts/current/handover', payload).expect(400);
      await a.post('shifts/current/handover', { ...payload, intendedReceiverId: receiver.id }).expect(200);
      const approve = 'shifts/' + preview.shiftId + '/approve';
      await manager.post(approve).expect(409);
      const area = await db.area.findUniqueOrThrow({ where: { name: 'Tầng 1' } });
      await b.post('shifts', { areaIds: [area.id] }).expect(200);
      expect((await manager.post(approve).expect(200)).body.status).toBe('CLOSED');
      expect(await db.serviceSession.findFirst({ orderBy: { id: 'asc' } })).toMatchObject({ assignedStaffId: receiver.id, status: session.status });
      expect((await db.serviceSession.findUniqueOrThrow({ where: { id: moved.id } })).assignedStaffId).toBe(receiver.id);
      expect(await orders()).toEqual(before);
      expect(await db.invoice.findUnique({ where: { id: invoice.id } })).toEqual(invoice);
      await a.get('audit').expect(403);
      const audit = await manager.get('audit?action=ITEM_WAIVED').expect(200);
      expect(audit.body.items[0]).toMatchObject({ approverId: supervisor.id, reason: 'Lỗi chất lượng' });
      const ledger = (await cashier.get('shifts/current/cash-closing-preview').expect(200)).body;
      expect(ledger.itemAdjustments).toMatchObject([
        { action: 'CANCEL_CONFIRMED', quantity: 1 },
        { action: 'ITEM_WAIVED', quantity: 1 },
      ]);
      const path = 'shifts/current/cash-closing';
      await cashier.post(path, { countedCash: 600000 }).expect(400);
      const result = await cashier.post(path, { countedCash: 600000, explanation: 'Tiền đầu ca' }).expect(200);
      expect(result.body.difference).toBe(600000);
      const detail = 'shifts/' + ledger.shiftId + '/cash-closing';
      await cashier.get(detail).expect(403);
      expect((await manager.get(detail).expect(200)).body.itemAdjustments).toEqual(ledger.itemAdjustments);
      const closure = 'shifts/' + ledger.shiftId + '/closure';
      await a.get(closure).expect(404);
      await manager.post('shifts/' + ledger.shiftId + '/reject', { reason: 'Đếm lại' }).expect(200);
      expect((await cashier.get(closure).expect(200)).body).toMatchObject({ status: 'OPEN', reason: 'Đếm lại' });
      await cashier.post(path, { countedCash: 0 }).expect(200);
      expect((await cashier.get(closure).expect(200)).body).toMatchObject({ status: 'HANDED_OVER', reason: null });
      await manager.post('shifts/' + ledger.shiftId + '/approve').expect(200);
      expect((await cashier.get(closure).expect(200)).body).toMatchObject({ status: 'CLOSED', reason: null });
    } finally {
      await app.close();
    }
  }, 30000);
});
