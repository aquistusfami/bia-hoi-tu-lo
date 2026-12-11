import type { TableStatus } from '../generated/prisma/client.js';
import { canTransition } from './table-state.js';

// Vòng đời bàn (docs/01 mục 6; BR-A10, BR-D01, BR-F10).
describe('canTransition', () => {
  it.each([
    ['AVAILABLE', 'OCCUPIED'],
    ['OCCUPIED', 'NEEDS_CLEANING'],
    ['NEEDS_CLEANING', 'AVAILABLE'],
  ] as const)('%s → %s được phép', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each([
    ['OCCUPIED', 'AVAILABLE'], // BR-E14, BR-F10: có khách không về Trống ngay
    ['OCCUPIED', 'OCCUPIED'], // BR-A10, BR-D09: không mở phiên trên bàn đang có khách
    ['NEEDS_CLEANING', 'OCCUPIED'], // phải dọn xong mới xếp khách
    ['AVAILABLE', 'NEEDS_CLEANING'],
    ['OUT_OF_SERVICE', 'OCCUPIED'],
  ] as [TableStatus, TableStatus][])('%s → %s bị chặn', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });
});
