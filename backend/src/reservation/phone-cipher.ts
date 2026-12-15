import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';

// BR-G06: số điện thoại khách lưu mã hóa AES-256-GCM ở tầng ứng dụng.
const PREFIX = 'gcm1';

/** Khóa từ PHONE_KEY. Khác JWT_SECRET, khóa này không được đổi giữa các lần chạy, nếu không SĐT đã lưu thành rác. */
export function resolvePhoneKey(): Buffer {
  const secret = process.env.PHONE_KEY;
  if (secret) return createHash('sha256').update(secret, 'utf8').digest();
  // shortcut: chưa đặt PHONE_KEY thì suy khóa từ DATABASE_URL (có mật khẩu CSDL) để seed và máy chủ dùng chung, không mất
  // dữ liệu khi khởi động lại; ai có chuỗi kết nối CSDL cũng giải mã được, nên khi chạy thật phải đặt PHONE_KEY riêng.
  new Logger('Reservation').warn('Chưa đặt PHONE_KEY, dùng khóa suy từ DATABASE_URL');
  return createHash('sha256').update(`phone:${process.env.DATABASE_URL ?? ''}`, 'utf8').digest();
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
