import type { TableStatus } from '../generated/prisma/client.js';

// Vòng đời bàn (docs/01 mục 6): Trống → Có khách → Chờ dọn → Trống.
// "Ngừng sử dụng" là trạng thái quản trị (UC-G03); docs/02 chưa có quy tắc chuyển vào/ra nên chưa cho phép ở đây.
const ALLOWED: Record<TableStatus, TableStatus[]> = {
  AVAILABLE: ['OCCUPIED'], // mở phiên, bàn đích khi chuyển hoặc ghép (BR-A10, BR-D01, BR-D03)
  OCCUPIED: ['NEEDS_CLEANING'], // kết thúc phiên, bàn nguồn khi chuyển (BR-E14, BR-D01)
  NEEDS_CLEANING: ['AVAILABLE'], // nhân viên xác nhận đã dọn (BR-F10)
  OUT_OF_SERVICE: [],
};

export const statusLabel: Record<TableStatus, string> = {
  AVAILABLE: 'Trống',
  OCCUPIED: 'Có khách',
  NEEDS_CLEANING: 'Chờ dọn',
  OUT_OF_SERVICE: 'Ngừng sử dụng',
};

export function canTransition(from: TableStatus, to: TableStatus): boolean {
  return ALLOWED[from].includes(to);
}
