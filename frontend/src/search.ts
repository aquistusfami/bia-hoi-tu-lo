// So khớp không dấu: gõ "lac rang" vẫn ra "Lạc rang". NFD không tách được đ nên đổi riêng.
export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
