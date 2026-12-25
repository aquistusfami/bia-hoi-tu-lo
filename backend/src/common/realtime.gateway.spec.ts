import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { connect, type Socket } from 'node:net';
import type { AuthUser } from '../auth/auth-user.js';
import { RealtimeGateway, WS_PATH } from './realtime.gateway.js';
import { WS_OPCODE } from './ws-protocol.js';

function maskFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const mask = randomBytes(4);
  const header = Buffer.from([0x80 | WS_OPCODE.TEXT, 0x80 | payload.length]);
  const masked = Buffer.allocUnsafe(payload.length);
  for (let i = 0; i < payload.length; i++) masked[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, masked]);
}

function readServerTexts(buf: Buffer): string[] {
  const out: string[] = [];
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const opcode = buf[offset] & 0x0f;
    let len = buf[offset + 1] & 0x7f;
    let hdr = 2;
    if (len === 126) {
      len = buf.readUInt16BE(offset + 2);
      hdr = 4;
    }
    if (offset + hdr + len > buf.length) break;
    if (opcode === WS_OPCODE.TEXT) {
      out.push(buf.subarray(offset + hdr, offset + hdr + len).toString('utf8'));
    }
    offset += hdr + len;
  }
  return out;
}

async function openWsClient(port: number, query: string): Promise<{ socket: Socket; initialData: string[] }> {
  const key = randomBytes(16).toString('base64');
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(
        `GET ${WS_PATH}?${query} HTTP/1.1\r\n` +
          `Host: 127.0.0.1:${port}\r\n` +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          `Sec-WebSocket-Key: ${key}\r\n` +
          'Sec-WebSocket-Version: 13\r\n\r\n',
      );
    });

    let raw = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      raw = Buffer.concat([raw, chunk]);
      const sep = raw.indexOf('\r\n\r\n');
      if (sep === -1) return;
      const headText = raw.subarray(0, sep).toString('utf8');
      socket.off('data', onData);
      if (!headText.startsWith('HTTP/1.1 101')) {
        socket.destroy();
        reject(new Error(headText.split('\r\n')[0]));
        return;
      }
      const rest = raw.subarray(sep + 4);
      resolve({ socket, initialData: readServerTexts(rest) });
    };
    socket.on('data', onData);
    socket.on('error', reject);
  });
}

describe('RealtimeGateway (việc 9, issue #16)', () => {
  let now: Date;
  let server: Server;
  let gateway: RealtimeGateway;
  let port: number;

  const waiter: AuthUser = { id: 1, username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' };
  const kitchen: AuthUser = { id: 2, username: 'bep01', fullName: 'Bếp 01', role: 'BEP' };
  const manager: AuthUser = { id: 3, username: 'quanca01', fullName: 'Quản ca 01', role: 'QUAN_CA' };

  beforeEach(async () => {
    now = new Date('2026-12-08T15:00:00Z');
    server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid server address');
    port = addr.port;

    const fakeAdapterHost = { httpAdapter: { getHttpServer: () => server } } as never;
    gateway = new RealtimeGateway({ now: () => now } as never, fakeAdapterHost);
    gateway.onModuleInit();
  });

  afterEach(async () => {
    gateway.onModuleDestroy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('từ chối kết nối thiếu vé, vé hết hạn hoặc dùng lại vé cũ (BR-G01)', async () => {
    await expect(openWsClient(port, '')).rejects.toThrow('401');

    const { ticket } = gateway.issueTicket(waiter);
    const first = await openWsClient(port, `ticket=${ticket}`);
    first.socket.destroy();

    // Vé chỉ dùng một lần
    await expect(openWsClient(port, `ticket=${ticket}`)).rejects.toThrow('401');

    // Vé hết hạn sau 60 giây
    const expired = gateway.issueTicket(waiter);
    now = new Date(now.getTime() + 61_000);
    await expect(openWsClient(port, `ticket=${expired.ticket}`)).rejects.toThrow('401');
  });

  it('đẩy đúng sự kiện tới trạm bếp/quầy, vai trò, khu vực và khử trùng phòng (NFR01, BR-B09)', async () => {
    const tWaiter = gateway.issueTicket(waiter).ticket;
    const tKitchen = gateway.issueTicket(kitchen).ticket;
    const tManager = gateway.issueTicket(manager).ticket;

    const cWaiter = await openWsClient(port, `ticket=${tWaiter}`);
    const cKitchen = await openWsClient(port, `ticket=${tKitchen}`);
    const cManager = await openWsClient(port, `ticket=${tManager}`);

    const receivedWaiter: string[] = [];
    const receivedKitchen: string[] = [];
    const receivedManager: string[] = [];
    cWaiter.socket.on('data', (d) => receivedWaiter.push(...readServerTexts(d)));
    cKitchen.socket.on('data', (d) => receivedKitchen.push(...readServerTexts(d)));
    cManager.socket.on('data', (d) => receivedManager.push(...readServerTexts(d)));

    // Phục vụ đăng ký theo dõi khu vực 1; thử đăng ký trộm role:QUAN_CA phải bị bỏ qua
    cWaiter.socket.write(maskFrame(JSON.stringify({ type: 'subscribe', rooms: ['area:1', 'role:QUAN_CA'] })));
    // Bếp thử nghe món của cả phiên và khu vực: bị bỏ qua (BR-G01)
    cKitchen.socket.write(maskFrame(JSON.stringify({ type: 'subscribe', rooms: ['area:1', 'session:5'] })));
    await new Promise((r) => setTimeout(r, 30));

    // Chỉ bếp và quản ca (thuộc station:KITCHEN) nhận order.sent
    gateway.notifyStation('KITCHEN', 'order.sent', { orderId: 99 });
    // Chỉ quản ca nhận cảnh báo P08
    gateway.notifyRole('QUAN_CA', 'payment.overdue', { paymentId: 7 });
    // Phục vụ nhận khi phát vào area:1 và user:1 cùng lúc (chỉ nhận 1 lần nhờ khử trùng)
    gateway.emitToRooms(['area:1', 'user:1', 'session:5'], 'line.ready', { lineId: 5 });

    await new Promise((r) => setTimeout(r, 40));

    expect(receivedKitchen.some((m) => m.includes('"order.sent"') && m.includes('"orderId":99'))).toBe(true);
    expect(receivedKitchen.some((m) => m.includes('"line.ready"'))).toBe(false);
    expect(receivedManager.some((m) => m.includes('"order.sent"'))).toBe(true);
    expect(receivedManager.some((m) => m.includes('"payment.overdue"'))).toBe(true);

    expect(receivedWaiter.some((m) => m.includes('"order.sent"'))).toBe(false);
    expect(receivedWaiter.some((m) => m.includes('"payment.overdue"'))).toBe(false);
    expect(receivedWaiter.filter((m) => m.includes('"line.ready"'))).toHaveLength(1);

    cWaiter.socket.destroy();
    cKitchen.socket.destroy();
    cManager.socket.destroy();
  });

  it('khách quét QR chỉ vào phòng qr:<token> khi hợp lệ và không đăng ký được phòng nhân viên (BR-B12)', async () => {
    gateway.registerQrVerifier(async (token) => token === 'valid-qr');

    await expect(openWsClient(port, 'qrToken=bad-qr')).rejects.toThrow('403');
    const cGuest = await openWsClient(port, 'qrToken=valid-qr');

    const receivedGuest: string[] = [];
    cGuest.socket.on('data', (d) => receivedGuest.push(...readServerTexts(d)));

    cGuest.socket.write(maskFrame(JSON.stringify({ type: 'subscribe', rooms: ['area:1', 'station:KITCHEN'] })));
    await new Promise((r) => setTimeout(r, 30));

    gateway.notifyStation('KITCHEN', 'order.sent', { orderId: 1 });
    gateway.notifyQr('valid-qr', 'line.status_changed', { lineId: 12, status: 'READY' });
    await new Promise((r) => setTimeout(r, 40));

    expect(receivedGuest.some((m) => m.includes('"order.sent"'))).toBe(false);
    expect(receivedGuest.some((m) => m.includes('"line.status_changed"'))).toBe(true);

    cGuest.socket.destroy();
  });
});
