import { Injectable } from '@nestjs/common';
import type { DbTx } from './prisma.service.js';

// BR-E08: dòng món thuộc hóa đơn đã có giao dịch thành công thì không hủy, không miễn tiền được nữa.
// session không đọc bảng của payment (CLAUDE.md), nên kiểm qua lớp trừu tượng này, cùng cách CurrentShift
// (docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.2, điểm cần chốt 5).
export abstract class BilledLineGuard {
  // Trong orderLineIds, trả các dòng đã thuộc hóa đơn Trả một phần hoặc Đã thanh toán. Truyền tx để đọc trong giao dịch đang mở.
  abstract lockedLineIds(orderLineIds: number[], tx?: DbTx): Promise<number[]>;
  // BR-E11, BR-E16: phiên có hóa đơn đã nhận tiền hoặc còn chuyển khoản Chờ xác nhận.
  abstract hasPaymentActivity(sessionId: number, tx?: DbTx): Promise<boolean>;
}

// Bản không khóa dòng nào, dùng trong unit test. Bản thật: payment/invoice-billed-line.guard.ts,
// cung cấp toàn cục qua BilledLineModule (BR-E08).
@Injectable()
export class NoBilledLineGuard extends BilledLineGuard {
  lockedLineIds(_orderLineIds: number[], _tx?: DbTx): Promise<number[]> {
    return Promise.resolve([]);
  }
  hasPaymentActivity(_sessionId: number, _tx?: DbTx): Promise<boolean> {
    return Promise.resolve(false);
  }
}
