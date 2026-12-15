export const MINUTE_MS = 60_000;

export const addMinutes = (at: Date, minutes: number): Date => new Date(at.getTime() + minutes * MINUTE_MS);

// BR-A03: mỗi lượt đặt giữ bàn trong khung [giờ đến, giờ đến + P02 + P03).
export function bookingWindow(arrival: Date, windowMinutes: number): { start: Date; end: Date } {
  return { start: arrival, end: addMinutes(arrival, windowMinutes) };
}

/** Hai khung cùng độ dài chồng nhau khi hai giờ đến cách nhau ít hơn độ dài khung; bằng đúng thì không chồng (BR-A03). */
export function overlaps(a: Date, b: Date, windowMinutes: number): boolean {
  return Math.abs(a.getTime() - b.getTime()) < windowMinutes * MINUTE_MS;
}
