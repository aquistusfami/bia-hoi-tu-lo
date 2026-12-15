import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';

// BR-G06: số điện thoại khách lưu mã hóa AES-256-GCM ở tầng ứng dụng.
const PREFIX = 'gcm1';

/** Khóa từ PHONE_KEY; chưa đặt thì dùng khóa ngẫu nhiên (mất khi khởi động lại) như JWT_SECRET. */
export function resolvePhoneKey(): Buffer {
  if (process.env.PHONE_KEY) return createHash('sha256').update(process.env.PHONE_KEY, 'utf8').digest();
  // shortcut: khóa ngẫu nhiên mỗi lần khởi động nên SĐT đã lưu không giải mã được lần sau; đặt PHONE_KEY khi chạy thật.
  new Logger('Reservation').warn('Chưa đặt PHONE_KEY, dùng khóa ngẫu nhiên');
  return randomBytes(32);
}

export function encryptPhone(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [PREFIX, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join(':');
}

/** null khi dữ liệu chưa mã hóa (bản ghi cũ) hoặc khóa khác lúc ghi. */
export function decryptPhone(stored: string, key: Buffer): string | null {
  const [prefix, iv, tag, data] = stored.split(':');
  if (prefix !== PREFIX || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** BR-G07: tên giữ dạng viết tắt, ví dụ "Nguyễn Văn An" → "N. V. A.". */
export function shortenName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((word) => `${word[0].toUpperCase()}.`)
    .join(' ');
}

@Injectable()
export class PhoneCipher {
  private readonly key = resolvePhoneKey();
  encrypt(plain: string): string {
    return encryptPhone(plain, this.key);
  }
  decrypt(stored: string): string | null {
    return decryptPhone(stored, this.key);
  }
}
