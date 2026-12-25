import { Test } from '@nestjs/testing';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/common/prisma.service.js';
import { RealtimeGateway } from '../src/common/realtime.gateway.js';
import { ClockService } from '../src/common/clock.service.js';

// Dữ liệu thay đổi qua từng bước. Chỉ bật trên CSDL tạm vừa seed.
describe.runIf(process.env.TV2_ISOLATED === '1')(
  'TV2 – đặt bàn và phiên',
  () => {
    it('1–5, 14–16 – từ đặt bàn đến gộp phiên và hết bàn', async () => {
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      const app = module.createNestApplication();
      app.setGlobalPrefix('api');
      app.useGlobalPipes(new StandardSchemaValidationPipe());
      await app.init();
      try {
        const db = app.get(PrismaService);
        const api = request(app.getHttpServer());
        const username = 'phucvu01';
        const { body } = await api
          .post('/api/auth/login')
          .send({ username, password: process.env.SEED_PASSWORD })
          .expect(200);
        const auth = 'Bearer ' + body.accessToken;
        const post = (path: string, data = {}) =>
          api
            .post('/api/' + path)
            .set('Authorization', auth)
            .send(data);
        const open = (id: number, guestCount = 4) =>
          post('sessions', { guestCount, tableIds: [id] });
        const session = (id: number) =>
          db.serviceSession.findUniqueOrThrow({ where: { id } });
        const table = (id: number) =>
          db.table.findUniqueOrThrow({ where: { id } });
        const active = async (sessionId: number) =>
          (
            await db.sessionTable.findMany({
              where: { sessionId, detachedAt: null },
              orderBy: { tableId: 'asc' },
            })
          ).map((t) => t.tableId);
        const free = await db.table.findMany({
          where: { status: 'AVAILABLE', reservations: { none: {} } },
          orderBy: [{ capacity: 'desc' }, { id: 'asc' }],
        });
        const [first, dest, late, extra, more, ...group] = free;
        const staff = await db.account.findUniqueOrThrow({
          where: { username },
        });
        // 1 – BR-A10
        await open(first.id, 0).expect(400);
        const into: number = (await open(first.id).expect(201)).body.id;
        expect(await session(into)).toMatchObject({
          guestCount: 4,
          status: 'SERVING',
          assignedStaffId: staff.id,
        });
        expect((await table(first.id)).status).toBe('OCCUPIED');

        // 3 – BR-A01–04, BR-A09, BR-G06
        const arrivalTime = new Date(Date.now() + 10 * 60000).toISOString();
        const book = (tableIds: number[], guestCount: number) =>
          post('reservations', {
            customerName: 'Đoàn TV2',
            phone: '0900000000',
            guestCount,
            arrivalTime,
            tableIds,
          });
        const ids = group
          .slice(0, 8)
          .map((t) => t.id)
          .sort((a, b) => a - b);
        const reservationId: number = (await book(ids, 30).expect(201)).body.id;
        const reservation = (id: number) =>
          db.reservation.findUniqueOrThrow({ where: { id } });
        expect((await reservation(reservationId)).phone).not.toBe('0900000000');
        expect((await reservation(reservationId)).arrivalTime.toISOString()).toBe(arrivalTime);
        await book([ids[0]], 1).expect(409);
        await open(ids[0]).expect(409);
        const checkIn = () =>
          post('sessions/from-reservation', { reservationId });
        const checked = await checkIn().expect(201);
        expect(checked.body).toMatchObject({ tableIds: ids, guestCount: 30 });
        expect((await reservation(reservationId)).status).toBe('CHECKED_IN');
        await checkIn().expect(409);

        // 5 – BR-A05, BR-A06
        const lateId: number = (await book([late.id], 2).expect(201)).body.id;
        const edit = (data: object) =>
          api
            .patch('/api/reservations/' + lateId)
            .set('Authorization', auth)
            .send(data);
        await edit({ guestCount: late.capacity + 1 }).expect(400);
        const other = (await book([extra.id], 2).expect(201)).body.id;
        await edit({ tableIds: [extra.id] }).expect(409);
        expect((await reservation(lateId)).guestCount).toBe(2);
        await edit({ guestCount: 3 }).expect(200);
        await post('reservations/' + other + '/cancel', {
          reason: 'CUSTOMER_CHANGED_MIND',
        }).expect(200);
        expect((await reservation(other)).status).toBe('CANCELLED');

        // 14 – BR-D01, BR-D02, BR-G05. A01 có món đang chế biến trong seed.
        const old = await db.table.findUniqueOrThrow({
          where: { code: '1' },
        });
        const { sessionId } = await db.sessionTable.findFirstOrThrow({
          where: { tableId: old.id, detachedAt: null },
        });
        const orders = () =>
          db.order.findMany({ where: { sessionId }, orderBy: { id: 'asc' } });
        const before = await orders();
        const line = await db.orderLine.findFirstOrThrow({
          where: {
            orderId: { in: before.map((o) => o.id) },
            status: 'IN_PROGRESS',
          },
        });
        const notify = vi.spyOn(app.get(RealtimeGateway), 'notifyStation');
        const transfer = (toTableId: number) =>
          post('sessions/' + sessionId + '/transfer-table', {
            fromTableId: old.id,
            toTableId,
            reason: 'PARTY_GREW',
          });
        await transfer(first.id).expect(409);
        await transfer(late.id).expect(409);
        await transfer(dest.id).expect(200);
        expect(await orders()).toEqual(before);
        expect(
          await db.orderLine.findUnique({ where: { id: line.id } }),
        ).toEqual(line);
        expect((await table(old.id)).status).toBe('NEEDS_CLEANING');
        expect(await active(sessionId)).toEqual([dest.id]);
        for (const station of ['KITCHEN', 'BAR'])
          expect(notify).toHaveBeenCalledWith(
            station,
            'ticket.table_changed',
            expect.objectContaining({ sessionId, toTableCodes: [dest.code] }),
          );
        expect(
          await db.auditLog.count({
            where: {
              action: 'SESSION_TABLE_TRANSFERRED',
              target: 'session:' + sessionId,
            },
          }),
        ).toBe(1);

        // BR-B08: bếp báo xong nhầm sau khi chuyển bàn, rồi đưa món về Đang làm.
        const login = await api.post('/api/auth/login')
          .send({ username: 'bep01', password: process.env.SEED_PASSWORD })
          .expect(200);
        const kitchen = 'Bearer ' + login.body.accessToken;
        const changeStatus = (action: string, status = 200, qtyPrepared?: number) =>
          api.patch('/api/order-lines/' + line.id + '/status')
            .set('Authorization', kitchen).send({ action, qtyPrepared }).expect(status);
        await changeStatus('READY');
        const ready = await api.get('/api/stations/KITCHEN/ready-lines')
          .set('Authorization', kitchen).expect(200);
        expect(ready.body).toContainEqual(expect.objectContaining({
          lineId: line.id, tableCodes: [dest.code], undoableQty: line.qtyOrdered,
        }));
        await changeStatus('UNDO_READY', 400);
        await changeStatus('UNDO_READY', 409, line.qtyOrdered + 1);
        expect((await changeStatus('UNDO_READY', 200, line.qtyOrdered)).body).toMatchObject({
          status: 'IN_PROGRESS', qtyPrepared: 0, readyAt: null,
        });
        expect(await db.auditLog.count({
          where: { action: 'READY_UNDONE', target: 'order_line:' + line.id },
        })).toBe(1);

        // 15 – BR-D03, BR-D09
        const attach = (tableIds: number[]) =>
          post('sessions/' + sessionId + '/attach-tables', {
            tableIds,
            reason: 'PARTY_GREW',
          });
        await attach([extra.id, late.id]).expect(409);
        expect((await table(extra.id)).status).toBe('AVAILABLE');
        await attach([extra.id, more.id]).expect(200);
        expect(await active(sessionId)).toEqual(
          [dest.id, extra.id, more.id].sort((a, b) => a - b),
        );
        expect(await orders()).toEqual(before);
        await open(extra.id).expect(409);

        // 4 – BR-A07. P01 = 20 phút, mô phỏng giờ máy chủ.
        const clock = vi.spyOn(app.get(ClockService), 'now');
        const after = (minutes: number) =>
          new Date(Date.parse(arrivalTime) + minutes * 60000);
        clock.mockReturnValue(after(21));
        const extend = () => post('reservations/' + lateId + '/extend');
        const noShow = () => post('reservations/' + lateId + '/no-show');
        const date = after(0).toLocaleDateString('sv-SE');
        const list = await api
          .get('/api/reservations?date=' + date)
          .set('Authorization', auth)
          .expect(200);
        expect(list.body).toContainEqual(
          expect.objectContaining({
            id: lateId,
            overdue: true,
            canExtend: true,
            guestCount: 3,
          }),
        );
        await extend().expect(200);
        await noShow().expect(409);
        clock.mockReturnValue(after(45));
        await extend().expect(409);
        await noShow().expect(200);
        expect((await reservation(lateId)).status).toBe('NO_SHOW');
        clock.mockRestore();
        await open(late.id, 2).expect(201);

        // 16 – BR-D04–06. Tạo hóa đơn và khoản thu mẫu để kiểm tra bảo toàn lịch sử.
        const merge = (customersConfirmed: boolean) =>
          post('sessions/' + into + '/merge', {
            mergeSessionId: sessionId,
            customersConfirmed,
          });
        await merge(false).expect(400);
        const invoice = await db.invoice.create({
          data: {
            sessionId,
            code: 'TV2',
            basedOnLineVersion: (await session(sessionId)).lineVersion,
            status: 'PARTIALLY_PAID',
          },
        });
        await merge(true).expect(409);
        expect(await orders()).toEqual(before);
        const shift = await db.shift.findFirstOrThrow({
          where: { staff: { username: 'thungan01' } },
          orderBy: { id: 'asc' },
        });
        const payment = await db.payment.create({
          data: {
            invoiceId: invoice.id,
            shiftId: shift.id,
            method: 'CASH',
            status: 'SUCCEEDED',
            amount: 50000,
            allocatedAmount: 50000,
            tenderedAmount: 50000,
            changeAmount: 0,
            requestKey: 'tv2-merge',
          },
        });
        await db.invoice.update({
          where: { id: invoice.id },
          data: { status: 'PAID', issuedAt: new Date() },
        });
        const guests = (await session(sessionId)).guestCount + (await session(into)).guestCount;
        await merge(true).expect(200);
        expect((await session(into)).guestCount).toBe(guests); // BR-D05
        expect(await session(sessionId)).toMatchObject({
          status: 'CLOSED',
          closeReason: 'MERGED',
        });
        expect(await active(sessionId)).toEqual([]);
        expect(await active(into)).toEqual(
          [first.id, dest.id, extra.id, more.id].sort((a, b) => a - b),
        );
        expect(
          await db.order.count({
            where: { sessionId: into, id: { in: before.map((o) => o.id) } },
          }),
        ).toBe(before.length);
        expect(
          (await db.invoice.findUniqueOrThrow({ where: { id: invoice.id } }))
            .sessionId,
        ).toBe(into);
        expect(
          await db.payment.findUnique({ where: { id: payment.id } }),
        ).toEqual(payment);

        // 2 – BR-A11, BR-D09. Lấp các bàn còn trống bằng phiên hợp lệ.
        const held = await api
          .get('/api/reservations/held-tables')
          .set('Authorization', auth)
          .expect(200);
        const remaining = await db.table.findMany({
          where: {
            status: 'AVAILABLE',
            id: { notIn: held.body.map((h: { tableId: number }) => h.tableId) },
          },
        });
        for (const t of remaining) await open(t.id, 1).expect(201);
        const count = await db.serviceSession.count();
        await open(first.id).expect(409);
        expect(await db.serviceSession.count()).toBe(count);
      } finally {
        vi.restoreAllMocks();
        await app.close();
      }
    }, 60000);
  },
);
