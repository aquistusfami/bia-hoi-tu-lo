import { randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit, Optional } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { AuthUser } from '../auth/auth-user.js';
import type { PrepStation, Role } from '../generated/prisma/client.js';
import { ClockService } from './clock.service.js';
import {
  computeWsAcceptKey,
  decodeWsFrames,
  encodeWsClose,
  encodeWsFrame,
  encodeWsText,
  WS_OPCODE,
} from './ws-protocol.js';

export const WS_PATH = '/api/ws';
const TICKET_TTL_MS = 60_000;
const HEARTBEAT_MS = 25_000;
const SUBSCRIBABLE_ROOM_RE = /^(area|session):\d+$/;

interface WsTicket {
  user: AuthUser;
  expiresAt: number;
}

interface WsClient {
  socket: Duplex;
  kind: 'staff' | 'guest';
  user?: AuthUser;
  rooms: Set<string>;
  buffer: Buffer;
  fragmentOpcode: number | null;
  fragmentChunks: Buffer[];
  alive: boolean;
}

export type QrTokenVerifier = (qrToken: string) => Promise<boolean>;

// Gateway WebSocket dùng chung (việc 9, issue #16): đẩy sự kiện real-time tới phục vụ, bếp/quầy, thu ngân, quản ca và trang QR.
@Injectable()
export class RealtimeGateway implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeGateway.name);
  private readonly tickets = new Map<string, WsTicket>();
  private readonly clients = new Set<WsClient>();
  private readonly roomIndex = new Map<string, Set<WsClient>>();
  private qrVerifier: QrTokenVerifier | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private boundServer: {
    on: (ev: string, fn: (...args: any[]) => void) => void;
    off?: (ev: string, fn: (...args: any[]) => void) => void;
    removeListener?: (ev: string, fn: (...args: any[]) => void) => void;
  } | null = null;

  private readonly onUpgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    void this.handleUpgrade(req, socket, head).catch((err: unknown) => {
      this.logger.error('Lỗi bắt tay WebSocket', err instanceof Error ? err.stack : String(err));
      if (!socket.destroyed) socket.destroy();
    });
  };

  constructor(
    private readonly clock: ClockService,
    @Optional() private readonly httpAdapterHost?: HttpAdapterHost,
  ) {}

  onModuleInit(): void {
    const server = this.httpAdapterHost?.httpAdapter?.getHttpServer?.() as typeof this.boundServer | undefined;
    if (server && typeof server.on === 'function') {
      this.boundServer = server;
      server.on('upgrade', this.onUpgradeHandler);
    }

    this.heartbeatTimer = setInterval(() => this.pingClients(), HEARTBEAT_MS);
    this.heartbeatTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.boundServer) {
      if (typeof this.boundServer.off === 'function') {
        this.boundServer.off('upgrade', this.onUpgradeHandler);
      } else if (typeof this.boundServer.removeListener === 'function') {
        this.boundServer.removeListener('upgrade', this.onUpgradeHandler);
      }
      this.boundServer = null;
    }
    for (const client of this.clients) {
      this.closeClient(client, 1001, 'Server shutting down');
    }
    this.tickets.clear();
  }

  // Đăng ký hàm kiểm tra qrToken còn hiệu lực (UC-B05 / BR-B12).
  registerQrVerifier(verifier: QrTokenVerifier): void {
    this.qrVerifier = verifier;
  }

  // Cấp vé ngắn hạn dùng một lần để trình duyệt mở WebSocket mà không đưa JWT lên URL.
  issueTicket(user: AuthUser): { ticket: string; expiresInSeconds: number } {
    const nowMs = this.clock.now().getTime();
    this.pruneExpiredTickets(nowMs);
    const ticket = randomBytes(24).toString('base64url');
    this.tickets.set(ticket, { user, expiresAt: nowMs + TICKET_TTL_MS });
    return { ticket, expiresInSeconds: TICKET_TTL_MS / 1000 };
  }

  getConnectedCount(): number {
    return this.clients.size;
  }

  emitToRoom(room: string, event: string, data: unknown): void {
    this.emitToRooms([room], event, data);
  }

  // Gửi tới nhiều phòng và tự khử trùng kết nối nếu một client nằm ở nhiều phòng.
  emitToRooms(rooms: string[], event: string, data: unknown): void {
    const targets = new Set<WsClient>();
    for (const room of rooms) {
      const members = this.roomIndex.get(room);
      if (!members) continue;
      for (const client of members) targets.add(client);
    }
    if (targets.size === 0) return;

    const frame = encodeWsText(JSON.stringify({ event, data, at: this.clock.now().toISOString() }));
    for (const client of targets) {
      this.sendRaw(client, frame);
    }
  }

  // Thông báo theo vai trò (ví dụ QUAN_CA cho BR-B09, BR-E09, BR-E11).
  notifyRole(role: Role, event: string, data: unknown): void {
    this.emitToRoom(`role:${role}`, event, data);
  }

  // Thông báo đích danh tới một nhân viên (ví dụ phục vụ phụ trách phiên).
  notifyUser(userId: number, event: string, data: unknown): void {
    this.emitToRoom(`user:${userId}`, event, data);
  }

  // Thông báo tới màn hình trạm bếp hoặc quầy bia (UC-B01, UC-B02, UC-C02).
  notifyStation(station: PrepStation, event: string, data: unknown): void {
    this.emitToRoom(`station:${station}`, event, data);
  }

  // Thông báo tới mọi nhân viên đang kết nối (ví dụ cập nhật thực đơn hết món BR-B03).
  notifyAllStaff(event: string, data: unknown): void {
    const frame = encodeWsText(JSON.stringify({ event, data, at: this.clock.now().toISOString() }));
    for (const client of this.clients) {
      if (client.kind === 'staff') this.sendRaw(client, frame);
    }
  }

  // Thông báo tới trang QR của phiên (UC-B05, BR-B12).
  notifyQr(qrToken: string, event: string, data: unknown): void {
    this.emitToRoom(`qr:${qrToken}`, event, data);
  }

  private async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
    if (parsedUrl.pathname !== WS_PATH) return;

    const wsKey = req.headers['sec-websocket-key'];
    const upgrade = req.headers.upgrade;
    if (typeof wsKey !== 'string' || !wsKey.trim() || upgrade?.toLowerCase() !== 'websocket') {
      this.rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    const ticket = parsedUrl.searchParams.get('ticket');
    const qrToken = parsedUrl.searchParams.get('qrToken');

    let clientInfo: { kind: 'staff'; user: AuthUser } | { kind: 'guest'; qrToken: string } | null = null;
    if (ticket) {
      const user = this.consumeTicket(ticket);
      if (!user) {
        this.rejectUpgrade(socket, 401, 'Unauthorized');
        return;
      }
      clientInfo = { kind: 'staff', user };
    } else if (qrToken) {
      const valid = this.qrVerifier ? await this.qrVerifier(qrToken) : false;
      if (!valid) {
        this.rejectUpgrade(socket, 403, 'Forbidden');
        return;
      }
      clientInfo = { kind: 'guest', qrToken };
    } else {
      this.rejectUpgrade(socket, 401, 'Unauthorized');
      return;
    }

    const accept = computeWsAcceptKey(wsKey);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const client: WsClient = {
      socket,
      kind: clientInfo.kind,
      user: clientInfo.kind === 'staff' ? clientInfo.user : undefined,
      rooms: new Set(),
      buffer: Buffer.alloc(0),
      fragmentOpcode: null,
      fragmentChunks: [],
      alive: true,
    };
    this.clients.add(client);

    if (clientInfo.kind === 'staff') {
      this.attachStaffRooms(client, clientInfo.user);
    } else {
      this.joinRoom(client, `qr:${clientInfo.qrToken}`);
    }

    socket.on('data', (chunk: Buffer) => this.onSocketData(client, chunk));
    socket.on('close', () => this.removeClient(client));
    socket.on('error', () => this.removeClient(client));

    this.sendRaw(
      client,
      encodeWsText(
        JSON.stringify({
          event: 'connected',
          data: { serverTime: this.clock.now().toISOString(), rooms: [...client.rooms] },
        }),
      ),
    );

    if (head.length > 0) this.onSocketData(client, head);
  }

  private attachStaffRooms(client: WsClient, user: AuthUser): void {
    this.joinRoom(client, `user:${user.id}`);
    this.joinRoom(client, `role:${user.role}`);
    if (user.role === 'BEP' || user.role === 'QUAN_CA') this.joinRoom(client, 'station:KITCHEN');
    if (user.role === 'QUAY_BIA' || user.role === 'QUAN_CA') this.joinRoom(client, 'station:BAR');
  }

  private consumeTicket(ticket: string): AuthUser | null {
    const nowMs = this.clock.now().getTime();
    this.pruneExpiredTickets(nowMs);
    const entry = this.tickets.get(ticket);
    if (!entry) return null;
    this.tickets.delete(ticket);
    return entry.expiresAt >= nowMs ? entry.user : null;
  }

  private pruneExpiredTickets(nowMs: number): void {
    for (const [key, entry] of this.tickets) {
      if (entry.expiresAt < nowMs) this.tickets.delete(key);
    }
  }

  private joinRoom(client: WsClient, room: string): void {
    client.rooms.add(room);
    let members = this.roomIndex.get(room);
    if (!members) {
      members = new Set();
      this.roomIndex.set(room, members);
    }
    members.add(client);
  }

  private leaveRoom(client: WsClient, room: string): void {
    client.rooms.delete(room);
    const members = this.roomIndex.get(room);
    if (!members) return;
    members.delete(client);
    if (members.size === 0) this.roomIndex.delete(room);
  }

  private onSocketData(client: WsClient, chunk: Buffer): void {
    if (!this.clients.has(client)) return;
    client.alive = true;
    client.buffer = client.buffer.length === 0 ? chunk : Buffer.concat([client.buffer, chunk]);

    const { frames, remainder, error } = decodeWsFrames(client.buffer);
    client.buffer = remainder;
    if (error) {
      this.closeClient(client, 1002, error);
      return;
    }

    for (const frame of frames) {
      if (frame.opcode === WS_OPCODE.CLOSE) {
        this.closeClient(client, 1000, '');
        return;
      }
      if (frame.opcode === WS_OPCODE.PING) {
        this.sendRaw(client, encodeWsFrame(WS_OPCODE.PONG, frame.payload));
        continue;
      }
      if (frame.opcode === WS_OPCODE.PONG) {
        client.alive = true;
        continue;
      }
      this.handleDataFrame(client, frame.fin, frame.opcode, frame.payload);
    }
  }

  private handleDataFrame(client: WsClient, fin: boolean, opcode: number, payload: Buffer): void {
    let messagePayload: Buffer | null = null;

    if (opcode === WS_OPCODE.TEXT || opcode === WS_OPCODE.BINARY) {
      if (fin) {
        messagePayload = payload;
      } else {
        client.fragmentOpcode = opcode;
        client.fragmentChunks = [payload];
      }
    } else if (opcode === WS_OPCODE.CONTINUATION && client.fragmentOpcode !== null) {
      client.fragmentChunks.push(payload);
      if (fin) {
        messagePayload = Buffer.concat(client.fragmentChunks);
        client.fragmentOpcode = null;
        client.fragmentChunks = [];
      }
    } else {
      this.closeClient(client, 1002, 'Khung điều khiển không hợp lệ');
      return;
    }

    if (messagePayload) this.handleClientMessage(client, messagePayload.toString('utf8'));
  }

  private handleClientMessage(client: WsClient, raw: string): void {
    let parsed: { type?: unknown; rooms?: unknown };
    try {
      parsed = JSON.parse(raw) as { type?: unknown; rooms?: unknown };
    } catch {
      return;
    }

    if (parsed.type === 'ping') {
      this.sendRaw(
        client,
        encodeWsText(JSON.stringify({ event: 'pong', data: { serverTime: this.clock.now().toISOString() } })),
      );
      return;
    }

    if (client.kind !== 'staff' || !Array.isArray(parsed.rooms)) return;
    // BR-G01: bếp, quầy bia chỉ xem món của trạm mình nên không được nghe phòng khu vực hay phòng phiên.
    if (client.user?.role === 'BEP' || client.user?.role === 'QUAY_BIA') return;

    const validRooms = parsed.rooms.filter((r): r is string => typeof r === 'string' && SUBSCRIBABLE_ROOM_RE.test(r));
    if (parsed.type === 'subscribe') {
      for (const room of validRooms) this.joinRoom(client, room);
    } else if (parsed.type === 'unsubscribe') {
      for (const room of validRooms) this.leaveRoom(client, room);
    }
  }

  private pingClients(): void {
    const pingFrame = encodeWsFrame(WS_OPCODE.PING);
    for (const client of this.clients) {
      if (!client.alive) {
        this.removeClient(client);
        client.socket.destroy();
        continue;
      }
      client.alive = false;
      this.sendRaw(client, pingFrame);
    }
  }

  private sendRaw(client: WsClient, frame: Buffer): void {
    if (client.socket.destroyed || !client.socket.writable) return;
    try {
      client.socket.write(frame);
    } catch {
      this.removeClient(client);
    }
  }

  private closeClient(client: WsClient, code: number, reason: string): void {
    this.sendRaw(client, encodeWsClose(code, reason));
    this.removeClient(client);
    if (!client.socket.destroyed) client.socket.end();
  }

  private removeClient(client: WsClient): void {
    if (!this.clients.delete(client)) return;
    for (const room of client.rooms) {
      this.leaveRoom(client, room);
    }
  }

  private rejectUpgrade(socket: Duplex, statusCode: number, statusText: string): void {
    if (!socket.destroyed && socket.writable) {
      socket.write(`HTTP/1.1 ${statusCode} ${statusText}\r\nConnection: close\r\n\r\n`);
      socket.end();
    }
  }
}
