import { Logger } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { OverdueTransferJob } from './overdue-transfer.job.js';
import { PaymentService } from './payment.service.js';

describe('OverdueTransferJob (BR-E11)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('mỗi phút kiểm một lần; một lần lỗi không làm dừng các lần sau', async () => {
    const flagOverdueTransfers = vi.fn().mockRejectedValueOnce(new Error('mất kết nối CSDL')).mockResolvedValue(1);
    const moduleRef = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [OverdueTransferJob, { provide: PaymentService, useValue: { flagOverdueTransfers } }],
    }).compile();
    await moduleRef.init();

    await vi.advanceTimersByTimeAsync(59_000);
    expect(flagOverdueTransfers).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(flagOverdueTransfers).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(flagOverdueTransfers).toHaveBeenCalledTimes(2);

    await moduleRef.close();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(flagOverdueTransfers).toHaveBeenCalledTimes(2);
  });
});
