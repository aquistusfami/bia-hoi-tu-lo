import type { DbTx } from './prisma.service.js';

// Thông tin ca đang mở của nhân viên (BR-F01, BR-F02). Module shift cung cấp bản cài đặt khi hoàn thiện.
export interface OpenShift {
  id: number;
  staffId: number;
  supervisorId: number;
  areaIds?: number[];
}

// Lớp trừu tượng đặt ở common để session, dispatch, payment kiểm tra ca mở mà không tạo vòng phụ thuộc với shift.
export abstract class CurrentShift {
  abstract findOpen(staffId: number, tx?: DbTx): Promise<OpenShift | null>;
  abstract require(staffId: number, tx?: DbTx): Promise<OpenShift>;
}
