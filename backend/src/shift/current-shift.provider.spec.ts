import { Injectable, Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { CommonModule } from '../common/common.module.js';
import { CurrentShift } from '../common/current-shift.js';
import { CurrentShiftProvider } from './current-shift.provider.js';
import { ShiftModule } from './shift.module.js';

describe('CurrentShift (BR-F01)', () => {
  it('trả ca đang mở; chưa nhận ca thì 403', async () => {
    const repo = { findOpenByStaff: vi.fn(async (id: number) => (id === 2 ? { id: 9, staffId: 2, supervisorId: 1, areas: [{ areaId: 4 }] } : null)) };
    const p = new CurrentShiftProvider(repo as never);
    expect(await p.require(2)).toEqual({ id: 9, staffId: 2, supervisorId: 1, areaIds: [4] });
    await expect(p.require(3)).rejects.toThrow('Bạn chưa nhận ca');
    expect(await p.findOpen(3)).toBeNull();
  });

  it('module khác inject CurrentShift mà không import ShiftModule', async () => {
    @Injectable()
    class FakePaymentService {
      constructor(readonly shifts: CurrentShift) {}
    }
    @Module({ providers: [FakePaymentService] })
    class FakePaymentModule {}

    const app = await Test.createTestingModule({ imports: [AuthenticationModule.forRoot({ accessToken: { key: 'k'.repeat(32) }, refreshToken: false }), CommonModule, ShiftModule, FakePaymentModule] }).compile();
    expect(app.get(FakePaymentService).shifts).toBeInstanceOf(CurrentShiftProvider);
  });
});
