import {
  describe,
  expect,
  it,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';
import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import type { PrismaService } from '../common/prisma.service.js';
import type { ReservationRepository } from './reservation.repository.js';
import { ReservationService } from './reservation.service.js';
import { createReservationSchema } from './reservation.schemas.js';
import {
  encryptPhone,
  decryptPhone,
  maskPhone,
} from './reservation-phone.js';

const input = {
  customerName: 'Nguyen Van A',
  phone: '0901234567',
  guestCount: 4,
  arrivalTime: new Date(
    Date.now() + 3600000,
  ).toISOString(),
  tableIds: [1],
};

beforeEach(() => {
  vi.stubEnv(
    'RESERVATION_PHONE_KEY',
    'a'.repeat(64),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function setup(capacity = 6, overlapping = false) {
  const tx = {
    $queryRaw: async () => [],
  };

  const prisma = {
    $transaction: async (
      callback: (transaction: typeof tx) => unknown,
    ) => callback(tx),
  } as unknown as PrismaService;

  const repository = {
    findTables: async () => [{ id: 1, capacity }],

    findOverlapping: async () =>
      overlapping ? { id: 2 } : null,

    create: async () => ({
      id: 1,
      status: 'BOOKED',
      phone: encryptPhone(input.phone),
    }),
  } as unknown as ReservationRepository;

  return new ReservationService(prisma, repository);
}

describe('ReservationService', () => {
  it('tạo lượt đặt bàn hợp lệ', async () => {
    const result = await setup().create(input);

    expect(result).toMatchObject({
      id: 1,
      status: 'BOOKED',
      phone: input.phone,
    });
  });

  it('từ chối khi không đủ sức chứa', async () => {
    await expect(
      setup(2).create(input),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('từ chối khi trùng lịch đặt', async () => {
    await expect(
      setup(6, true).create(input),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('từ chối giờ đặt trong quá khứ', async () => {
    await expect(
      setup().create({
        ...input,
        arrivalTime: '2020-01-01T10:00:00Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('từ chối số khách bằng 0', () => {
    expect(
      createReservationSchema.safeParse({
        ...input,
        guestCount: 0,
      }).success,
    ).toBe(false);
  });

  it('từ chối danh sách bàn trùng lặp', () => {
    expect(
      createReservationSchema.safeParse({
        ...input,
        tableIds: [1, 1],
      }).success,
    ).toBe(false);
  });
});

describe('Reservation phone encryption', () => {
  it('không lưu số điện thoại dạng văn bản gốc', () => {
    expect(encryptPhone(input.phone))
      .not.toBe(input.phone);
  });

  it('mỗi lần mã hóa tạo ciphertext khác nhau', () => {
    expect(encryptPhone(input.phone))
      .not.toBe(encryptPhone(input.phone));
  });

  it('giải mã đúng số điện thoại ban đầu', () => {
    expect(decryptPhone(encryptPhone(input.phone)))
      .toBe(input.phone);
  });

  it('che số điện thoại đúng định dạng', () => {
    expect(maskPhone(input.phone))
      .toBe('******4567');
  });

  it('từ chối giải mã bằng khóa không đúng', () => {
    const encrypted = encryptPhone(input.phone);

    vi.stubEnv(
      'RESERVATION_PHONE_KEY',
      'b'.repeat(64),
    );

    expect(() => decryptPhone(encrypted)).toThrow();
  });
});