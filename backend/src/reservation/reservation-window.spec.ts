import { bookingWindow, overlaps } from './reservation-window.js';

// BR-A03: khung [giờ đến, giờ đến + P02 + P03); P02 + P03 = 180 phút.
const WINDOW = 150 + 30;
const at = (h: number, m = 0) => new Date(2026, 11, 15, h, m, 0, 0);

describe('khung giờ đặt bàn (BR-A03)', () => {
  it('khung kéo dài đúng P02 + P03 phút kể từ giờ đến', () => {
    const { start, end } = bookingWindow(at(19), WINDOW);
    expect(start).toEqual(at(19));
    expect(end).toEqual(at(22));
  });

  it('chồng khi giờ đến cách nhau ít hơn độ dài khung', () => {
    expect(overlaps(at(19), at(21, 59), WINDOW)).toBe(true);
    expect(overlaps(at(19), at(18, 59), WINDOW)).toBe(true);
  });

  it('biên: khung trước kết thúc đúng lúc khung sau bắt đầu thì không chồng', () => {
    expect(overlaps(at(19), at(22), WINDOW)).toBe(false);
    expect(overlaps(at(19), at(16), WINDOW)).toBe(false);
  });

  it('cùng giờ đến thì chồng', () => {
    expect(overlaps(at(19), at(19), WINDOW)).toBe(true);
  });
});
