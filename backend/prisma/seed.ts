// Dữ liệu mẫu (việc 8, issue #15). Chạy: npx prisma db seed. Chạy lại không sao:
// - danh mục, tham số, tài khoản dùng upsert theo khóa tự nhiên (mã P, username, tên khu vực, mã bàn, tên món…);
// - dữ liệu nghiệp vụ mẫu (ca, phiên, order, lượt đặt) chỉ tạo khi CSDL chưa có phiên nào.
// Ai cần thêm tham số P hay dữ liệu mẫu thì thêm vào file này. Giá là đồng, đã gồm thuế (P14).
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type PrepStation, type Role } from '../src/generated/prisma/client.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const hasher = new PasswordHasher();
const password = process.env.SEED_PASSWORD || 'Bia@2026';
const supervisorPin = process.env.SEED_PIN || '2468';

// ---- Tham số P01–P20 (docs/02-quy-tac-nghiep-vu.md) ----
const params = [
  { code: 'P01', name: 'Thời gian giữ bàn khi khách đặt đến muộn', value: { minutes: 20 } },
  { code: 'P02', name: 'Thời lượng mặc định một lượt đặt bàn', value: { minutes: 150 } },
  { code: 'P03', name: 'Khoảng đệm giữa hai lượt đặt trên cùng bàn', value: { minutes: 30 } },
  { code: 'P04', name: 'Bàn đã đặt không nhận khách vãng lai trước giờ đặt', value: { minutes: 60 } },
  { code: 'P05', name: 'Giảm giá thu ngân được tự áp', value: { maxPercent: 5, maxAmount: 50000 } },
  { code: 'P06', name: 'Thời gian chờ món trước khi cảnh báo chậm', value: { minutes: 15 } },
  { code: 'P07', name: 'Chính sách trả đồ uống', value: { text: 'Chỉ chai/lon còn nguyên nắp; bia hơi đã rót không trả' } },
  { code: 'P08', name: 'Thời gian chờ xác nhận chuyển khoản trước khi báo quản ca', value: { minutes: 5 } },
  { code: 'P09', name: 'Chênh lệch tiền cuối ca phải lập biên bản', value: { amount: 50000 } },
  { code: 'P10', name: 'Tự khóa thiết bị khi không thao tác', value: { minutes: 5 } },
  { code: 'P11', name: 'Nhập sai PIN', value: { maxAttempts: 5, lockMinutes: 15 } },
  { code: 'P12', name: 'Thời hạn lưu số điện thoại của lượt đặt bàn', value: { days: 90 } },
  { code: 'P13', name: 'Nhóm thuế và thuế suất có thời hạn', value: { text: 'Lưu ở bảng tax_group, tax_rate' } },
  { code: 'P14', name: 'Giá niêm yết đã gồm thuế', value: { enabled: true } },
  { code: 'P15', name: 'Phương pháp tính thuế của quán', value: { method: 'KHAU_TRU' } },
  { code: 'P16', name: 'Tỷ lệ % GTGT ngành ăn uống và mức giảm', value: { ratePercent: 3, reductionPercent: 20, reductionUntil: '2026-12-31' } },
  { code: 'P17', name: 'Dùng hóa đơn điện tử từ máy tính tiền', value: { enabled: true } },
  { code: 'P18', name: 'Phụ thu (phí phục vụ, ngày lễ)', value: { percent: 0 } },
  { code: 'P19', name: 'Thông tin người bán in trên hóa đơn', value: { name: 'Bia hơi Tự Lo', address: 'Hà Nội', taxCode: '0000000000' } },
  // Tài khoản thử (#102): chưa có tài khoản thật của quán. Có thì quản ca sửa ở UC-G03 và đặt demo = false.
  { code: 'P20', name: 'Tài khoản nhận chuyển khoản của quán', value: { bankBin: '970436', accountNo: '0123456789', accountName: 'BIA HOI TU LO DEMO', demo: true } },
];

// ---- Tài khoản: mỗi vai trò một người, thêm phục vụ 02 để thử bàn giao ca (UC-F02) ----
const accounts: { username: string; fullName: string; role: Role; pin?: boolean }[] = [
  { username: 'phucvu01', fullName: 'Phục vụ 01', role: 'PHUC_VU' },
  { username: 'phucvu02', fullName: 'Phục vụ 02', role: 'PHUC_VU' },
  { username: 'bep01', fullName: 'Bếp 01', role: 'BEP' },
  { username: 'quaybia01', fullName: 'Quầy bia 01', role: 'QUAY_BIA' },
  { username: 'thungan01', fullName: 'Thu ngân 01', role: 'THU_NGAN' },
  { username: 'quanca01', fullName: 'Quản ca 01', role: 'QUAN_CA', pin: true }, // PIN để thử UC-G04
];

// ---- Danh mục: khu vực, bàn ----
const areas = ['Tầng 1', 'Sân vườn', 'Tầng 2'];
const tables: { code: string; capacity: number; area: string; outOfService?: boolean }[] = [
  ...['A01', 'A02', 'A03', 'A04', 'A05', 'A06'].map((code) => ({ code, capacity: 4, area: 'Tầng 1' })),
  ...['S01', 'S02', 'S03', 'S04'].map((code) => ({ code, capacity: 6, area: 'Sân vườn' })),
  { code: 'B01', capacity: 8, area: 'Tầng 2' },
  { code: 'B02', capacity: 8, area: 'Tầng 2' },
  { code: 'B03', capacity: 10, area: 'Tầng 2' },
  { code: 'B04', capacity: 10, area: 'Tầng 2', outOfService: true },
];

// ---- Thuế (P13): đồ ăn, đồ uống không cồn 8% tới 31/12/2026, 10% từ 01/01/2027; bia rượu 10% ----
const FOOD = 'Đồ ăn, đồ uống không cồn';
const ALCOHOL = 'Bia, rượu';
const taxRates = [
  { group: FOOD, rate: '8.00', validFrom: '2025-07-01', validTo: '2026-12-31' },
  { group: FOOD, rate: '10.00', validFrom: '2027-01-01', validTo: null },
  { group: ALCOHOL, rate: '10.00', validFrom: '2025-07-01', validTo: null },
];

// ---- Thực đơn: món và đơn vị bán ----
type Unit = { name: string; price: number; bottlesPerUnit?: number; refundPerBottle?: number };
const menu: { name: string; station: PrepStation; alcohol?: boolean; quick?: boolean; soldOut?: boolean; active?: boolean; units: Unit[] }[] = [
  { name: 'Bia hơi', station: 'BAR', alcohol: true, quick: true, units: [{ name: 'cốc', price: 15000 }, { name: 'ca', price: 60000 }] },
  {
    name: 'Bia Hà Nội chai', station: 'BAR', alcohol: true,
    units: [{ name: 'chai', price: 20000 }, { name: 'két', price: 380000, bottlesPerUnit: 20, refundPerBottle: 19000 }],
  },
  { name: 'Bia Tiger lon', station: 'BAR', alcohol: true, units: [{ name: 'lon', price: 25000 }] },
  { name: 'Rượu Vodka Hà Nội', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 120000 }] },
  { name: 'Coca-Cola', station: 'BAR', units: [{ name: 'lon', price: 15000 }] },
  { name: 'Trà đá', station: 'BAR', quick: true, units: [{ name: 'cốc', price: 5000 }] },
  { name: 'Lạc rang', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 20000 }] },
  { name: 'Đậu phụ rán', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 40000 }] },
  { name: 'Nem chua rán', station: 'KITCHEN', units: [{ name: 'đĩa', price: 60000 }] },
  { name: 'Ngô chiên', station: 'KITCHEN', units: [{ name: 'đĩa', price: 50000 }] },
  { name: 'Gà rang muối', station: 'KITCHEN', units: [{ name: 'đĩa', price: 150000 }] },
  { name: 'Lẩu riêu cua', station: 'KITCHEN', units: [{ name: 'nồi', price: 250000 }] },
  { name: 'Cá trắm nướng', station: 'KITCHEN', soldOut: true, units: [{ name: 'đĩa', price: 180000 }] }, // thử BR-B03
  { name: 'Ốc luộc', station: 'KITCHEN', active: false, units: [{ name: 'đĩa', price: 70000 }] }, // ngừng bán
];

async function seedCatalog() {
  for (const p of params) await prisma.param.upsert({ where: { code: p.code }, update: {}, create: p });

  for (const a of accounts) {
    await prisma.account.upsert({
      where: { username: a.username },
      update: {},
      create: {
        username: a.username,
        fullName: a.fullName,
        role: a.role,
        passwordHash: await hasher.hash(password),
        pinHash: a.pin ? await hasher.hash(supervisorPin) : null,
      },
    });
  }

  for (const name of areas) await prisma.area.upsert({ where: { name }, update: {}, create: { name } });
  const areaId = Object.fromEntries((await prisma.area.findMany()).map((a) => [a.name, a.id]));
  for (const t of tables) {
    await prisma.table.upsert({
      where: { code: t.code },
      update: {},
      create: { code: t.code, capacity: t.capacity, areaId: areaId[t.area], status: t.outOfService ? 'OUT_OF_SERVICE' : 'AVAILABLE' },
    });
  }

  for (const name of [FOOD, ALCOHOL]) {
    const forAlcohol = name === ALCOHOL; // BR-H01
    await prisma.taxGroup.upsert({ where: { name }, update: { forAlcohol }, create: { name, forAlcohol } });
  }
  const groupId = Object.fromEntries((await prisma.taxGroup.findMany()).map((g) => [g.name, g.id]));
  for (const r of taxRates) {
    const exists = await prisma.taxRate.findFirst({ where: { taxGroupId: groupId[r.group], validFrom: new Date(r.validFrom) } });
    if (!exists) {
      await prisma.taxRate.create({
        data: { taxGroupId: groupId[r.group], rate: r.rate, validFrom: new Date(r.validFrom), validTo: r.validTo ? new Date(r.validTo) : null },
      });
    }
  }

  for (const m of menu) {
    const item = await prisma.menuItem.upsert({
      where: { name: m.name },
      update: {},
      create: {
        name: m.name,
        station: m.station,
        isAlcohol: m.alcohol ?? false,
        quickServe: m.quick ?? false,
        soldOut: m.soldOut ?? false,
        active: m.active ?? true,
        taxGroupId: groupId[m.alcohol ? ALCOHOL : FOOD],
      },
    });
    for (const u of m.units) {
      await prisma.saleUnit.upsert({
        where: { menuItemId_name: { menuItemId: item.id, name: u.name } },
        update: {},
        create: { menuItemId: item.id, ...u },
      });
    }
  }
}

// Dữ liệu nghiệp vụ mẫu để thử các nhóm A–F: ca đang mở, một phiên có order ở nhiều trạng thái, một lượt đặt bàn.
async function seedOperations() {
  if ((await prisma.serviceSession.count()) > 0) return false;

  const acc = Object.fromEntries((await prisma.account.findMany()).map((a) => [a.username, a.id]));
  const area = Object.fromEntries((await prisma.area.findMany()).map((a) => [a.name, a.id]));
  const table = Object.fromEntries((await prisma.table.findMany()).map((t) => [t.code, t.id]));
  const unit = async (item: string, name: string) =>
    prisma.saleUnit.findFirstOrThrow({ where: { name, menuItem: { name: item } } });
  const now = new Date();
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

  await prisma.$transaction(async (tx) => {
    // Ca: quản ca và phục vụ 01 đang trong ca (BR-F01); phục vụ 01 phụ trách Tầng 1.
    await tx.shift.create({ data: { staffId: acc.quanca01, supervisorId: acc.quanca01, startedAt: minutesAgo(120) } });
    await tx.shift.create({
      data: { staffId: acc.phucvu01, supervisorId: acc.quanca01, startedAt: minutesAgo(115), areas: { create: [{ areaId: area['Tầng 1'] }] } },
    });
    for (const u of ['bep01', 'quaybia01', 'thungan01']) {
      await tx.shift.create({ data: { staffId: acc[u], supervisorId: acc.quanca01, startedAt: minutesAgo(110) } });
    }

    // Phiên đang phục vụ ở bàn A01, 4 khách.
    const session = await tx.serviceSession.create({
      data: {
        guestCount: 4,
        openedAt: minutesAgo(60),
        qrToken: randomBytes(16).toString('base64url'),
        assignedStaffId: acc.phucvu01,
        tables: { create: [{ tableId: table.A01, attachedAt: minutesAgo(60) }] },
      },
    });
    await tx.table.update({ where: { id: table.A01 }, data: { status: 'OCCUPIED' } });

    // Order đã gửi: dòng ở Đang làm, Sẵn sàng (phục vụ một phần), Đã phục vụ.
    const biaHoi = await unit('Bia hơi', 'cốc');
    const lac = await unit('Lạc rang', 'đĩa');
    const nem = await unit('Nem chua rán', 'đĩa');
    const ga = await unit('Gà rang muối', 'đĩa');
    const sent = await tx.order.create({
      data: {
        sessionId: session.id,
        createdById: acc.phucvu01,
        createdAt: minutesAgo(55),
        requestKey: '00000000-0000-4000-8000-000000000001',
        sentAt: minutesAgo(54),
        sentById: acc.phucvu01,
      },
    });
    const bar = await tx.prepTicket.create({ data: { orderId: sent.id, station: 'BAR', createdAt: minutesAgo(54), printCount: 1 } });
    const kitchen = await tx.prepTicket.create({ data: { orderId: sent.id, station: 'KITCHEN', createdAt: minutesAgo(54), printCount: 1 } });
    await tx.orderLine.createMany({
      data: [
        { orderId: sent.id, prepTicketId: bar.id, saleUnitId: biaHoi.id, unitPrice: biaHoi.price, status: 'READY',
          qtyOrdered: 8, qtySent: 8, qtyPrepared: 8, qtyServed: 4, readyAt: minutesAgo(10) }, // phục vụ một phần (UC-C01 A1)
        { orderId: sent.id, prepTicketId: kitchen.id, saleUnitId: lac.id, unitPrice: lac.price, status: 'SERVED',
          qtyOrdered: 1, qtySent: 1, qtyPrepared: 1, qtyServed: 1, readyAt: minutesAgo(45) },
        { orderId: sent.id, prepTicketId: kitchen.id, saleUnitId: nem.id, unitPrice: nem.price, status: 'IN_PROGRESS',
          qtyOrdered: 2, qtySent: 2 }, // thử hủy món đang làm (UC-C02 A2, A3)
        { orderId: sent.id, prepTicketId: kitchen.id, saleUnitId: ga.id, unitPrice: ga.price, status: 'SENT',
          qtyOrdered: 1, qtySent: 1, note: 'ít cay' }, // thử hủy món chưa làm (UC-C02 luồng chính)
      ],
    });

    // Order nháp chưa gửi (BR-B04).
    const coca = await unit('Coca-Cola', 'lon');
    await tx.order.create({
      data: {
        sessionId: session.id,
        createdById: acc.phucvu01,
        lines: { create: [{ saleUnitId: coca.id, unitPrice: coca.price, qtyOrdered: 2 }] },
      },
    });

    // Lượt đặt bàn tối nay: 10 khách, giữ S01 và S02 (BR-A02).
    const tonight = new Date(now);
    tonight.setHours(19, 0, 0, 0);
    if (tonight < now) tonight.setDate(tonight.getDate() + 1);
    await tx.reservation.create({
      data: {
        customerName: 'Anh Minh',
        phone: '0900000000',
        guestCount: 10,
        arrivalTime: tonight,
        note: 'Sinh nhật',
        tables: { create: [{ tableId: table.S01 }, { tableId: table.S02 }] },
      },
    });
  });
  return true;
}

await seedCatalog();
const createdOps = await seedOperations();
await prisma.$disconnect();
console.log(
  `Seed xong: ${accounts.length} tài khoản (mật khẩu ${process.env.SEED_PASSWORD ? '(SEED_PASSWORD)' : password}, ` +
    `PIN quản ca ${process.env.SEED_PIN ? '(SEED_PIN)' : supervisorPin}), ${params.length} tham số, ${tables.length} bàn, ${menu.length} món; ` +
    (createdOps ? 'đã tạo dữ liệu nghiệp vụ mẫu.' : 'dữ liệu nghiệp vụ mẫu đã có, bỏ qua.'),
);
