import { Test } from '@nestjs/testing';
import { RealtimeGateway } from '../common/realtime.gateway.js';
import { RealtimeRoleNotifier, ROLE_NOTIFIER, type RoleNotifier } from './ports.js';

describe('RealtimeRoleNotifier (BR-E09, BR-E11)', () => {
    it('tách type thành tên sự kiện, phần còn lại thành data khi báo quản ca', async () => {
        const notifyRole = vi.fn();
        const moduleRef = await Test.createTestingModule({
            providers: [
                { provide: RealtimeGateway, useValue: { notifyRole } },
                { provide: ROLE_NOTIFIER, useClass: RealtimeRoleNotifier },
            ],
        }).compile();

        moduleRef.get<RoleNotifier>(ROLE_NOTIFIER).notifyRole('QUAN_CA', {
            type: 'TRANSFER_EXCESS',
            paymentId: 7,
            invoiceCode: 'HD-0001',
            excess: 20_000,
        });

        expect(notifyRole).toHaveBeenCalledTimes(1);
        expect(notifyRole).toHaveBeenCalledWith('QUAN_CA', 'TRANSFER_EXCESS', {
            paymentId: 7,
            invoiceCode: 'HD-0001',
            excess: 20_000,
        });
    });
});
