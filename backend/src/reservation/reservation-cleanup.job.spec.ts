import { Logger } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { ReservationCleanupJob } from './reservation-cleanup.job.js';
import { ReservationService } from './reservation.service.js';

describe('ReservationCleanupJob (BR-G07)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('mỗi ngày dọn một lần; lỗi một lần không làm dừng các lần sau', async () => {
    const purgeExpiredPhones = vi.fn().mockRejectedValueOnce(new Error('mất kết nối CSDL')).mockResolvedValue(2);
    const moduleRef = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [ReservationCleanupJob, { provide: ReservationService, useValue: { purgeExpiredPhones } }],
    }).compile();
    await moduleRef.init();

    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000 - 1_000);
    expect(purgeExpiredPhones).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(purgeExpiredPhones).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(purgeExpiredPhones).toHaveBeenCalledTimes(2);

    await moduleRef.close();
    await vi.advanceTimersByTimeAsync(2 * 24 * 60 * 60_000);
    expect(purgeExpiredPhones).toHaveBeenCalledTimes(2);
  });
});
