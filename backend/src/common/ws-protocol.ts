import { createHash } from 'node:crypto';

// Chuỗi ma thuật chuẩn RFC 6455 dùng trong bắt tay WebSocket.
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const DEFAULT_MAX_WS_FRAME_BYTES = 64 * 1024;

export const WS_OPCODE = {
  CONTINUATION: 0x0,
  TEXT: 0x1,
  BINARY: 0x2,
  CLOSE: 0x8,
  PING: 0x9,
  PONG: 0xa,
} as const;

export interface DecodedWsFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
}

export function computeWsAcceptKey(secWebSocketKey: string): string {
  return createHash('sha1').update(`${secWebSocketKey.trim()}${WS_GUID}`).digest('base64');
}

export function encodeWsFrame(opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  const len = payload.length;
  let header: Buffer;

  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65_536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return len === 0 ? header : Buffer.concat([header, payload]);
}

export function encodeWsText(text: string): Buffer {
  return encodeWsFrame(WS_OPCODE.TEXT, Buffer.from(text, 'utf8'));
}

export function encodeWsClose(code = 1000, reason = ''): Buffer {
  const reasonBuf = Buffer.from(reason, 'utf8');
  const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
  payload.writeUInt16BE(code, 0);
  reasonBuf.copy(payload, 2);
  return encodeWsFrame(WS_OPCODE.CLOSE, payload);
}

// Giải mã các khung WebSocket gửi từ client (bắt buộc có mask theo RFC 6455).
export function decodeWsFrames(
  buffer: Buffer,
  maxFrameBytes = DEFAULT_MAX_WS_FRAME_BYTES,
): { frames: DecodedWsFrame[]; remainder: Buffer; error?: string } {
  const frames: DecodedWsFrame[] = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const byte0 = buffer[offset];
    const byte1 = buffer[offset + 1];
    const fin = (byte0 & 0x80) !== 0;
    const opcode = byte0 & 0x0f;
    const masked = (byte1 & 0x80) !== 0;
    let payloadLen = byte1 & 0x7f;
    let headerLen = 2;

    if (!masked) {
      return { frames, remainder: Buffer.alloc(0), error: 'Khung WebSocket từ client phải được mask' };
    }

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      const len64 = buffer.readBigUInt64BE(offset + 2);
      if (len64 > BigInt(maxFrameBytes)) {
        return { frames, remainder: Buffer.alloc(0), error: 'Khung WebSocket vượt quá kích thước cho phép' };
      }
      payloadLen = Number(len64);
      headerLen = 10;
    }

    if (payloadLen > maxFrameBytes) {
      return { frames, remainder: Buffer.alloc(0), error: 'Khung WebSocket vượt quá kích thước cho phép' };
    }

    const totalLen = headerLen + 4 + payloadLen;
    if (offset + totalLen > buffer.length) break;

    const maskOffset = offset + headerLen;
    const payloadOffset = maskOffset + 4;
    const payload = Buffer.allocUnsafe(payloadLen);
    for (let i = 0; i < payloadLen; i++) {
      payload[i] = buffer[payloadOffset + i] ^ buffer[maskOffset + (i & 3)];
    }

    frames.push({ fin, opcode, payload });
    offset += totalLen;
  }

  return { frames, remainder: buffer.subarray(offset) };
}
