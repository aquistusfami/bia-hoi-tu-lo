// Dữ liệu mẫu: tham số P cần cho đăng nhập và một tài khoản mỗi vai trò.
// Chạy lại không sao (upsert). Ai cần thêm tham số P hay dữ liệu mẫu thì thêm vào file này.
import 'dotenv/config';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Role } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const hasher = new PasswordHasher();
const password = process.env.SEED_PASSWORD || 'Bia@2026';

const params = [
  { code: 'P10', name: 'Tự khóa thiết bị khi không thao tác', value: { minutes: 5 } },
  { code: 'P11', name: 'Nhập sai PIN', value: { maxAttempts: 5, lockMinutes: 15 } },
];

const accounts: { username: string; fullName: string; role: Role }[] = [
  { username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' },
  { username: 'bep01', fullName: 'Bếp 01', role: 'BEP' },
  { username: 'quaybia01', fullName: 'Quầy bia 01', role: 'QUAY_BIA' },
  { username: 'thungan01', fullName: 'Thu ngân 01', role: 'THU_NGAN' },
  { username: 'quanca01', fullName: 'Quản ca 01', role: 'QUAN_CA' },
];

for (const p of params) await prisma.param.upsert({ where: { code: p.code }, update: {}, create: p });
for (const a of accounts) {
  await prisma.account.upsert({
    where: { username: a.username },
    update: {},
    create: { ...a, passwordHash: await hasher.hash(password) },
  });
}
await prisma.$disconnect();
console.log(`Seed xong: ${accounts.length} tài khoản, mật khẩu ${process.env.SEED_PASSWORD ? '(SEED_PASSWORD)' : password}`);
