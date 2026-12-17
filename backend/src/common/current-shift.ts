import type { DbTx } from './prisma.service.js';

export interface OpenShift {
  id: number;
  staffId: number;
  supervisorId: number;
  areaIds: number[]; // khu vực được giao trong ca (UC-F01)
}

// BR-F01: module nghiệp vụ lấy ca đang mở qua lớp trừu tượng này, không import ShiftModule,
// để không có vòng phụ thuộc (vd. shift ..> payment khi bàn giao, payment cần shiftId khi thu tiền).
// ShiftModule cung cấp bản cài đặt toàn cục.
export abstract class CurrentShift {
  // Ca đang mở của nhân viên; chưa nhận ca thì ném ForbiddenException. Truyền tx để đọc trong giao dịch đang mở.
  abstract require(staffId: number, tx?: DbTx): Promise<OpenShift>;
  // Như require nhưng trả null thay vì ném lỗi (vd. lọc theo khu vực khi có ca, UC-B04).
  abstract findOpen(staffId: number, tx?: DbTx): Promise<OpenShift | null>;
  // Ca còn Mở không (chưa gửi chốt). Dùng cho BR-F09: chỉ ghi sang ca khác khi ca gốc đã chốt.
  abstract isOpen(shiftId: number, tx?: DbTx): Promise<boolean>;
}
