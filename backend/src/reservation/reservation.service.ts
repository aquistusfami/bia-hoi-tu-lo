import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../common/prisma.service.js';
import { ReservationRepository } from './reservation.repository.js';
import type { CreateReservationInput } from './reservation.schemas.js';
import { decryptPhone } from './reservation-phone.js';

@Injectable()
export class ReservationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reservations: ReservationRepository,
  ) {}

  async findAll() {
    const reservations = await this.reservations.findAll();

    return reservations.map((reservation) => ({
      ...reservation,
      phone: decryptPhone(reservation.phone),
    }));
  }

  async findById(id: number) {
    const reservation = await this.reservations.findById(id);

    if (!reservation) {
      throw new NotFoundException(
        'Không tìm thấy lượt đặt bàn',
      );
    }

    return {
      ...reservation,
      phone: decryptPhone(reservation.phone),
    };
  }

  async create(input: CreateReservationInput) {
    const arrivalTime = new Date(input.arrivalTime);

    if (arrivalTime.getTime() <= Date.now()) {
      throw new BadRequestException(
        'Giờ đến phải lớn hơn thời điểm hiện tại',
      );
    }

    const duration = 180 * 60 * 1000;
    const from = new Date(
      arrivalTime.getTime() - duration,
    );
    const to = new Date(
      arrivalTime.getTime() + duration,
    );

    return this.prisma.$transaction(async (tx) => {
      const tableIds = [...new Set(input.tableIds)].sort(
        (a, b) => a - b,
      );

      for (const id of tableIds) {
        await tx.$queryRaw`
          SELECT id FROM dining_table
          WHERE id = ${id}
          FOR UPDATE
        `;
      }

      const tables = await this.reservations.findTables(
        tableIds,
        tx,
      );

      if (tables.length !== tableIds.length) {
        throw new NotFoundException(
          'Có bàn không tồn tại',
        );
      }

      const capacity = tables.reduce(
        (sum, table) => sum + table.capacity,
        0,
      );

      if (capacity < input.guestCount) {
        throw new BadRequestException(
          'Tổng sức chứa của các bàn không đủ (BR-A02)',
        );
      }

      const overlapping =
        await this.reservations.findOverlapping(
          tableIds,
          from,
          to,
          tx,
        );

      if (overlapping) {
        throw new ConflictException(
          'Bàn đã được đặt trong khung giờ này (BR-A03)',
        );
      }

      const reservation = await this.reservations.create(
        { ...input, tableIds },
        tx,
      );

      return {
        ...reservation,
        phone: decryptPhone(reservation.phone),
      };
    });
  }
}