import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/common/prisma.service.js';
import { addDays, localDate } from '../src/payment/tax-schedule.js';

// Chỉ chạy trên bản sao tạm vừa seed. Các bài thử thay đổi lịch và giao dịch mẫu.
describe.runIf(process.env.TV1_ISOLATED === '1')('Tài chính quản ca', () => {
  async function setup() {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
    const db = app.get(PrismaService);
    const api = request(app.getHttpServer());
    const login = async (username: string) => {
      const { body } = await api.post('/api/auth/login').send({ username, password: process.env.SEED_PASSWORD }).expect(200);
      return 'Bearer ' + body.accessToken;
    };
    const token = await login('quanca01');
    const post = (path: string, data: object, auth = token) => api.post('/api/' + path).set('Authorization', auth).send(data);
    return { app, db, api, token, login, post };
  }

  it('BR-E09: chỉ quản ca được đánh dấu và chỉ một lần kể cả khi hai máy cùng gửi', async () => {
    const { app, db, api, login, token, post } = await setup();
    try {
      const cashier = await login('thungan01');
      const payment = await db.payment.findFirstOrThrow({ where: { method: 'BANK_TRANSFER', status: 'SUCCEEDED' } });
      const id = payment.id;
      await db.payment.update({
        where: { id }, data: { amount: payment.amount + 20000, excessStatus: 'AWAITING_REFUND', excessAmount: 20000 },
      });
      const data = { refundRef: 'TEST-001', reason: 'Khách chuyển dư' };
      const url = `payments/${id}/refund-excess`;
      await api.get('/api/payments/excess').set('Authorization', cashier).expect(403);
      await post(url, data, cashier).expect(403);
      await post(url, { ...data, reason: '  ' }).expect(400);
      const results = await Promise.all([post(url, data), post(url, data)]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
      expect(await db.payment.findUnique({ where: { id } })).toMatchObject({
        excessStatus: 'REFUNDED', excessRefundRef: data.refundRef, excessRefundReason: data.reason,
        allocatedAmount: payment.allocatedAmount, amount: payment.amount + 20000,
      });
      expect(await db.auditLog.count({ where: { target: `payment:${id}`, action: 'EXCESS_REFUNDED' } })).toBe(1);
      const list = await api.get('/api/payments/excess').set('Authorization', token).expect(200);
      expect(list.body).not.toContainEqual(expect.objectContaining({ id }));
    } finally { await app.close(); }
  });

  it('UC-H01: chặn sửa mức hiện tại, giữ nguyên lịch khi sửa lỗi và khôi phục mức cũ khi xóa', async () => {
    const { app, db, login, post, api, token } = await setup();
    try {
      const today = localDate(new Date());
      const validFrom = addDays(today, 2);
      const reason = 'Kiểm tra lịch';
      const group = { name: 'Nhóm kiểm thử', forAlcohol: false, rate: 8.2, reason };
      await post('tax-rates/groups', group, await login('thungan01')).expect(403);
      const taxGroupId: number = (await post('tax-rates/groups', group).expect(201)).body.id;
      const query = () => db.taxRate.findMany({ where: { taxGroupId }, orderBy: { validFrom: 'asc' } });
      const [first] = await query();
      const base = { taxGroupId, reason };
      await post('tax-rates/revise', { ...base, id: first.id, replacement: null }).expect(400);
      await post('tax-rates', { ...base, validFrom, rate: 9 }).expect(201);
      const before = await query();
      const edit = { ...base, id: before[1].id };
      await post('tax-rates/revise', { ...edit, replacement: { validFrom: today, rate: 5 } }).expect(400);
      expect(await query()).toEqual(before);
      await post('tax-rates/revise', { ...edit, replacement: { validFrom, rate: 6 } }).expect(201);
      const updated = await query();
      expect(Number(updated[1].rate)).toBe(6);
      await post('tax-rates/revise', { ...base, id: updated[1].id, replacement: null }).expect(201);
      expect(await query()).toEqual([first]);
      const csv = await api.get(`/api/reports/revenue-by-tax?from=${today}&to=${today}&format=csv`).set('Authorization', token).expect(200);
      expect(csv.text).toContain('Tổng cộng');
    } finally { await app.close(); }
  });
});
