import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { TableService } from '../catalog/table.service.js';
import { CurrentShift } from '../common/current-shift.js';
import {
  isUniqueViolation,
  PrismaService,
} from '../common/prisma.service.js';
import {
  type OpenedSession,
  SessionLifecycleRepository,
} from './session-lifecycle.repository.js';

export interface OpenSessionInput {
  guestCount: number;
  tableIds: number[];
}

@Injectable()
export class SessionLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionLifecycleRepository,
    private readonly tables: TableService,
    private readonly currentShift: CurrentShift,
  ) {}

  async open(
    input: OpenSessionInput,
    user: AuthUser,
  ): Promise<OpenedSession> {
    const tableIds = [...new Set(input.tableIds)];

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx);
        await this.tables.occupy(tableIds, tx);

        const heldReservation = await tx.reservation.findFirst({
          where: {
            status: 'BOOKED',
            arrivalTime: {
              lte: new Date(Date.now() + 60 * 60 * 1000),
            },
            tables: {
              some: {
                tableId: { in: tableIds },
              },
            },
          },
          select: { id: true },
        });

        if (heldReservation) {
          throw new ConflictException(
            'Bàn đang được giữ cho khách đã đặt (BR-A04)',
          );
        }

        const qrToken = randomBytes(24).toString('base64url');

        return this.sessions.create(
          {
            guestCount: input.guestCount,
            assignedStaffId: user.id,
            qrToken,
          },
          tableIds,
          tx,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Bàn vừa được mở phiên bởi người khác (BR-D09)',
        );
      }

      throw error;
    }
  }

  async openFromReservation(
    reservationId: number,
    user: AuthUser,
  ): Promise<OpenedSession> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.currentShift.require(user.id, tx);

        await tx.$queryRaw`
          SELECT id FROM reservation
          WHERE id = ${reservationId}
          FOR UPDATE
        `;

        const reservation = await tx.reservation.findUnique({
          where: { id: reservationId },
          include: { tables: true },
        });

        if (!reservation) {
          throw new NotFoundException(
            'Không tìm thấy lượt đặt bàn',
          );
        }

        if (reservation.status !== 'BOOKED') {
          throw new ConflictException(
            'Lượt đặt không còn ở trạng thái Đã đặt',
          );
        }

        const tableIds = reservation.tables
          .map((table) => table.tableId)
          .sort((a, b) => a - b);

        if (tableIds.length === 0) {
          throw new ConflictException(
            'Lượt đặt chưa được gán bàn',
          );
        }

        await this.tables.occupy(tableIds, tx);

        const heldByOther = await tx.reservation.findFirst({
          where: {
            id: { not: reservationId },
            status: 'BOOKED',
            arrivalTime: {
              lte: new Date(Date.now() + 60 * 60 * 1000),
            },
            tables: {
              some: {
                tableId: { in: tableIds },
              },
            },
          },
          select: { id: true },
        });

        if (heldByOther) {
          throw new ConflictException(
            'Bàn đang được giữ cho lượt đặt khác',
          );
        }

        const session = await this.sessions.create(
          {
            guestCount: reservation.guestCount,
            assignedStaffId: user.id,
            qrToken: randomBytes(24).toString('base64url'),
            reservationId,
          },
          tableIds,
          tx,
        );

        await tx.reservation.update({
          where: { id: reservationId },
          data: { status: 'CHECKED_IN' },
        });

        return session;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Lượt đặt hoặc bàn đã được mở phiên',
        );
      }

      throw error;
    }
  }
}