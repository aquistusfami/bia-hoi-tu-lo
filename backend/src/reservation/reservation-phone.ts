import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';

function getKey(): Buffer {
  const value = process.env.RESERVATION_PHONE_KEY;

  if (!value || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error(
      'RESERVATION_PHONE_KEY must contain 64 hex characters',
    );
  }

  return Buffer.from(value, 'hex');
}

export function encryptPhone(phone: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    'aes-256-gcm',
    getKey(),
    iv,
  );

  const encrypted = Buffer.concat([
    cipher.update(phone, 'utf8'),
    cipher.final(),
  ]);

  return [
    iv.toString('hex'),
    cipher.getAuthTag().toString('hex'),
    encrypted.toString('hex'),
  ].join(':');
}

export function decryptPhone(value: string): string {
  const [iv, tag, encrypted] = value.split(':');

  const decipher = createDecipheriv(
    'aes-256-gcm',
    getKey(),
    Buffer.from(iv, 'hex'),
  );

  decipher.setAuthTag(Buffer.from(tag, 'hex'));

  return Buffer.concat([
    decipher.update(Buffer.from(encrypted, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

export function maskPhone(phone: string): string {
  return '*'.repeat(Math.max(0, phone.length - 4))
    + phone.slice(-4);
}