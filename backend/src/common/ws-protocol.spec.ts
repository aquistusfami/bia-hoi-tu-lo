import { randomBytes } from 'node:crypto';
import { computeWsAcceptKey, decodeWsFrames, encodeWsClose, encodeWsFrame, encodeWsText, WS_OPCODE } from './ws-protocol.js';

function maskClientFrame(opcode: number, payload: Buffer, fin = true): Buffer {
  const mask = randomBytes(4);
  const len = payload.length;
  const header =
    len < 126
      ? Buffer.from([(fin ? 0x80 : 0) | opcode, 0x80 | len])
      : (() => {
          const buf = Buffer.allocUnsafe(4);
          buf[0] = (fin ? 0x80 : 0) | opcode;
          buf[1] = 0x80 | 126;
          buf.writeUInt16BE(len, 2);
          return buf;
        })();

  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, mask, masked]);
}

describe('ws-protocol (RFC 6455)', () => {
  it('tính đúng Sec-WebSocket-Accept theo vector chuẩn RFC 6455', () => {
    expect(computeWsAcceptKey('dGhlIHNhbXBsZSBub25jZQ==')).toBe('s3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  });

  it('mã hóa khung text ngắn và trung bình (>= 126 byte)', () => {
    const shortFrame = encodeWsText('hello');
    expect(shortFrame[0]).toBe(0x81);
    expect(shortFrame[1]).toBe(5);
    expect(shortFrame.subarray(2).toString('utf8')).toBe('hello');

    const longText = 'a'.repeat(300);
    const longFrame = encodeWsText(longText);
    expect(longFrame[0]).toBe(0x81);
    expect(longFrame[1]).toBe(126);
    expect(longFrame.readUInt16BE(2)).toBe(300);
    expect(longFrame.subarray(4).toString('utf8')).toBe(longText);
  });

  it('giải mã khung client có mask, giữ phần dư chưa đủ khung và tách nhiều khung', () => {
    const f1 = maskClientFrame(WS_OPCODE.TEXT, Buffer.from('{"type":"ping"}', 'utf8'));
    const f2 = maskClientFrame(WS_OPCODE.PING, Buffer.from('hi', 'utf8'));
    const partial = f2.subarray(0, 3);

    const step1 = decodeWsFrames(Buffer.concat([f1, partial]));
    expect(step1.error).toBeUndefined();
    expect(step1.frames).toHaveLength(1);
    expect(step1.frames[0].payload.toString('utf8')).toBe('{"type":"ping"}');
    expect(step1.remainder.length).toBe(3);

    const step2 = decodeWsFrames(Buffer.concat([step1.remainder, f2.subarray(3)]));
    expect(step2.frames).toHaveLength(1);
    expect(step2.frames[0].opcode).toBe(WS_OPCODE.PING);
    expect(step2.frames[0].payload.toString('utf8')).toBe('hi');
    expect(step2.remainder.length).toBe(0);
  });

  it('từ chối khung không mask hoặc vượt quá kích thước tối đa', () => {
    const unmasked = encodeWsFrame(WS_OPCODE.TEXT, Buffer.from('abc', 'utf8'));
    expect(decodeWsFrames(unmasked).error).toBeDefined();

    const oversized = maskClientFrame(WS_OPCODE.TEXT, Buffer.alloc(200, 1));
    expect(decodeWsFrames(oversized, 100).error).toBeDefined();
  });

  it('tạo đúng khung đóng kết nối', () => {
    const closeFrame = encodeWsClose(1000, 'bye');
    expect(closeFrame[0]).toBe(0x88);
    expect(closeFrame.readUInt16BE(2)).toBe(1000);
    expect(closeFrame.subarray(4).toString('utf8')).toBe('bye');
  });
});
