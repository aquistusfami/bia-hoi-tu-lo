// Dữ liệu mẫu (việc 8, issue #15). Chạy: npx prisma db seed. Chạy lại không sao:
// - danh mục, tham số, tài khoản dùng upsert theo khóa tự nhiên (mã P, username, tên khu vực, mã bàn, tên món…);
// - dữ liệu nghiệp vụ mẫu (ca, phiên, order, lượt đặt) chỉ tạo khi CSDL chưa có phiên nào.
// Ai cần thêm tham số P hay dữ liệu mẫu thì thêm vào file này. Giá là đồng, đã gồm thuế (P14).
import 'dotenv/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type PrepStation, type Role } from '../src/generated/prisma/client.js';
import { encryptPhone, resolvePhoneKey } from '../src/reservation/phone-cipher.js';

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' }) });
const hasher = new PasswordHasher();
const password = process.env.SEED_PASSWORD || 'Bia@2026';
const supervisorPin = process.env.SEED_PIN || '2468';
// BR-G06: SĐT của lượt đặt mẫu cũng lưu mã hóa như dữ liệu thật.
const phoneKey = resolvePhoneKey();
const staffPin = process.env.SEED_STAFF_PIN || '1357'; // UC-G01 A6: đổi người nhanh bằng PIN; dữ liệu mẫu nên dùng chung một PIN

// ---- Tham số P01–P20 (docs/02-quy-tac-nghiep-vu.md) ----
const params = [
  { code: 'P01', name: 'Thời gian giữ bàn khi khách đặt đến muộn', value: { minutes: 20 } },
  { code: 'P02', name: 'Thời lượng mặc định một lượt đặt bàn', value: { minutes: 240 } },
  { code: 'P03', name: 'Khoảng đệm giữa hai lượt đặt trên cùng bàn', value: { minutes: 30 } },
  { code: 'P04', name: 'Bàn đã đặt không nhận khách vãng lai trước giờ đặt', value: { minutes: 60 } },
  { code: 'P05', name: 'Giảm giá thu ngân được tự áp', value: { maxPercent: 5, maxAmount: 50000 } },
  { code: 'P06', name: 'Thời gian chờ món trước khi cảnh báo chậm', value: { minutes: 15 } },
  { code: 'P07', name: 'Chính sách trả đồ', value: { text: 'Chai/lon còn nguyên nắp và hàng đóng gói chưa bóc (lạc gói, khăn lạnh); bia hơi đã rót và món đã chế biến không trả' } },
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

// ---- Tài khoản: nhân sự một quán bia hơi cỡ vừa (ca tối 4–5 phục vụ). Tên là tên giả. ----
// Test e2e dùng username 01/02: giữ nguyên; phucvu02 không vào ca sẵn để thử nhận bàn giao (UC-F02).
const accounts: { username: string; fullName: string; role: Role; pin?: boolean }[] = [
  { username: 'phucvu01', fullName: 'Nguyễn Văn Hùng', role: 'PHUC_VU' },
  { username: 'phucvu02', fullName: 'Trần Thị Lan', role: 'PHUC_VU' },
  { username: 'phucvu03', fullName: 'Lê Minh Tuấn', role: 'PHUC_VU' },
  { username: 'phucvu04', fullName: 'Phạm Thu Hà', role: 'PHUC_VU' },
  { username: 'phucvu05', fullName: 'Đỗ Quang Huy', role: 'PHUC_VU' },
  { username: 'bep01', fullName: 'Vũ Văn Thắng', role: 'BEP' },
  { username: 'bep02', fullName: 'Hoàng Thị Mai', role: 'BEP' },
  { username: 'quaybia01', fullName: 'Bùi Đức Long', role: 'QUAY_BIA' },
  { username: 'quaybia02', fullName: 'Ngô Văn Sơn', role: 'QUAY_BIA' },
  { username: 'thungan01', fullName: 'Đặng Thị Hương', role: 'THU_NGAN' },
  { username: 'thungan02', fullName: 'Lý Thanh Thảo', role: 'THU_NGAN' },
  { username: 'quanca01', fullName: 'Trịnh Văn Bình', role: 'QUAN_CA', pin: true }, // PIN để thử UC-G04
  { username: 'quanca02', fullName: 'Mai Thị Ngọc', role: 'QUAN_CA', pin: true },
];

// ---- Danh mục: khu vực, bàn ----
// Bia hơi Hà Nội: phần lớn khách ngồi tầng 1 và vỉa hè (bàn nhựa thấp), sân vườn cho nhóm, tầng 2 cho đặt tiệc.
const areas = ['Tầng 1', 'Sân vườn', 'Tầng 2', 'Vỉa hè'];
const tables: { code: string; capacity: number; area: string; outOfService?: boolean }[] = [
  ...['A01', 'A02', 'A03', 'A04', 'A05', 'A06'].map((code) => ({ code, capacity: 4, area: 'Tầng 1' })),
  ...['S01', 'S02', 'S03', 'S04'].map((code) => ({ code, capacity: 6, area: 'Sân vườn' })),
  { code: 'B01', capacity: 8, area: 'Tầng 2' },
  { code: 'B02', capacity: 8, area: 'Tầng 2' },
  { code: 'B03', capacity: 10, area: 'Tầng 2' },
  { code: 'B04', capacity: 10, area: 'Tầng 2', outOfService: true },
  // Thêm sau các bàn cũ để id bàn A01–B04 không đổi (kịch bản test chọn bàn theo id).
  ...['A07', 'A08', 'A09', 'A10', 'A11', 'A12'].map((code) => ({ code, capacity: 4, area: 'Tầng 1' })),
  ...['S05', 'S06', 'S07', 'S08'].map((code) => ({ code, capacity: 6, area: 'Sân vườn' })),
  { code: 'B05', capacity: 12, area: 'Tầng 2' },
  { code: 'B06', capacity: 12, area: 'Tầng 2' },
  ...['V01', 'V02', 'V03', 'V04', 'V05', 'V06', 'V07', 'V08', 'V09', 'V10'].map((code) => ({ code, capacity: 4, area: 'Vỉa hè' })),
];

// ---- Thuế (P13): đồ ăn, đồ uống không cồn 8% tới 31/12/2026, 10% từ 01/01/2027; nước ngọt có đường và bia rượu 10% ----
const FOOD = 'Đồ ăn, đồ uống không cồn';
const ALCOHOL = 'Bia, rượu';
const SUGARY = 'Nước ngọt trên 5g đường/100ml'; // BR-H01
const taxRates = [
  { group: FOOD, rate: '8.00', validFrom: '2025-07-01', validTo: '2026-12-31' },
  { group: FOOD, rate: '10.00', validFrom: '2027-01-01', validTo: null },
  { group: ALCOHOL, rate: '10.00', validFrom: '2025-07-01', validTo: null },
  { group: SUGARY, rate: '10.00', validFrom: '2026-01-01', validTo: null },
];

// ---- Thực đơn: món và đơn vị bán ----
type Unit = { name: string; price: number; bottlesPerUnit?: number; refundPerBottle?: number; returnable?: boolean };
const menu: { name: string; station: PrepStation; alcohol?: boolean; sugary?: boolean; quick?: boolean; soldOut?: boolean; active?: boolean; units: Unit[] }[] = [
  { name: 'Bia hơi', station: 'BAR', alcohol: true, quick: true, units: [{ name: 'cốc', price: 15000 }, { name: 'ca', price: 60000 }] },
  {
    name: 'Bia Hà Nội chai', station: 'BAR', alcohol: true,
    units: [{ name: 'chai', price: 20000, returnable: true }, { name: 'két', price: 380000, bottlesPerUnit: 20, refundPerBottle: 19000, returnable: true }],
  },
  { name: 'Bia Tiger lon', station: 'BAR', alcohol: true, units: [{ name: 'lon', price: 25000, returnable: true }] },
  { name: 'Rượu Vodka Hà Nội', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 120000, returnable: true }] },
  { name: 'Coca-Cola', station: 'BAR', sugary: true, units: [{ name: 'lon', price: 15000, returnable: true }] },
  { name: 'Trà đá', station: 'BAR', quick: true, units: [{ name: 'cốc', price: 5000 }] },
  { name: 'Lạc rang', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 20000 }] },
  { name: 'Đậu rán', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 35000 }] }, // chấm mắm tôm
  { name: 'Nem chua rán', station: 'KITCHEN', units: [{ name: 'đĩa', price: 60000 }] },
  { name: 'Ngô chiên', station: 'KITCHEN', units: [{ name: 'đĩa', price: 50000 }] },
  { name: 'Gà rang muối', station: 'KITCHEN', units: [{ name: 'đĩa', price: 150000 }] },
  { name: 'Lẩu riêu cua', station: 'KITCHEN', units: [{ name: 'nồi', price: 250000 }] },
  { name: 'Cá trắm nướng', station: 'KITCHEN', soldOut: true, units: [{ name: 'đĩa', price: 180000 }] }, // thử BR-B03
  { name: 'Ốc luộc', station: 'KITCHEN', active: false, units: [{ name: 'đĩa', price: 70000 }] }, // ngừng bán
  // Thêm theo thực đơn quán bia hơi Hà Nội (tham khảo menu quán Cầu Cót và bảng món của đại lý bia hơi Hà Nội, 12/2026);
  // giá bán ước theo mặt bằng quán bình dân, đã gồm thuế.
  { name: 'Bia Trúc Bạch chai', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 30000, returnable: true }] },
  { name: 'Bia Hà Nội lon', station: 'BAR', alcohol: true, units: [{ name: 'lon', price: 20000, returnable: true }] },
  { name: 'Bia Heineken lon', station: 'BAR', alcohol: true, units: [{ name: 'lon', price: 30000, returnable: true }] },
  { name: 'Rượu nếp cái hoa vàng', station: 'BAR', alcohol: true, units: [{ name: 'chai 500ml', price: 80000, returnable: true }] },
  { name: 'Nước suối', station: 'BAR', quick: true, units: [{ name: 'chai', price: 10000, returnable: true }] },
  { name: 'Nước chanh', station: 'BAR', units: [{ name: 'cốc', price: 20000 }] },
  { name: 'Khăn lạnh', station: 'BAR', quick: true, units: [{ name: 'cái', price: 3000, returnable: true }] }, // đồ tính tiền gọi như món (BR-C11), chưa bóc thì trả được
  { name: 'Lạc luộc', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 25000 }] },
  { name: 'Bánh đa nướng', station: 'KITCHEN', quick: true, units: [{ name: 'cái', price: 10000 }] },
  { name: 'Dưa chuột chẻ', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 25000 }] },
  { name: 'Nem chua Thanh Hóa', station: 'KITCHEN', quick: true, units: [{ name: 'chục', price: 50000 }] },
  { name: 'Nem Phùng trộn thính', station: 'KITCHEN', units: [{ name: 'đĩa', price: 60000 }] },
  { name: 'Đậu tẩm hành', station: 'KITCHEN', units: [{ name: 'đĩa', price: 50000 }] },
  { name: 'Khoai tây chiên', station: 'KITCHEN', units: [{ name: 'đĩa', price: 40000 }] },
  { name: 'Dồi sụn rán', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Nộm tai heo hoa chuối', station: 'KITCHEN', units: [{ name: 'đĩa', price: 60000 }] },
  { name: 'Nộm sứa', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Chân gà nướng', station: 'KITCHEN', units: [{ name: 'đĩa', price: 80000 }] },
  { name: 'Cá chỉ vàng nướng', station: 'KITCHEN', units: [{ name: 'đĩa', price: 50000 }] },
  { name: 'Mực khô nướng', station: 'KITCHEN', units: [{ name: 'con', price: 150000 }] },
  { name: 'Sụn gà rang muối', station: 'KITCHEN', units: [{ name: 'đĩa', price: 100000 }] },
  { name: 'Cánh gà chiên mắm', station: 'KITCHEN', units: [{ name: 'đĩa', price: 90000 }] },
  { name: 'Ếch chiên bơ tỏi', station: 'KITCHEN', units: [{ name: 'đĩa', price: 110000 }] },
  { name: 'Lòng xào dưa', station: 'KITCHEN', units: [{ name: 'đĩa', price: 80000 }] },
  { name: 'Bê xào lăn', station: 'KITCHEN', units: [{ name: 'đĩa', price: 130000 }] },
  { name: 'Bò nhúng giấm', station: 'KITCHEN', units: [{ name: 'suất', price: 280000 }] },
  { name: 'Rau muống xào tỏi', station: 'KITCHEN', units: [{ name: 'đĩa', price: 35000 }] },
  { name: 'Lẩu Thái hải sản', station: 'KITCHEN', units: [{ name: 'nồi', price: 450000 }] },
  // Tháp 3 lít, lít thêm vào món Bia hơi ở cuối để id các đơn vị bán cũ không đổi (kịch bản kb18, kb23 ghi cứng id).
  { name: 'Bia hơi', station: 'BAR', alcohol: true, quick: true, units: [{ name: 'tháp', price: 100000 }, { name: 'lít', price: 45000 }] },
  { name: 'Lạc gói', station: 'BAR', quick: true, units: [{ name: 'gói', price: 10000, returnable: true }] }, // để sẵn trên bàn, chưa bóc thì trả được (P07)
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
        pinHash: await hasher.hash(a.pin ? supervisorPin : staffPin),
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

  for (const name of [FOOD, ALCOHOL, SUGARY]) {
    const forAlcohol = name === ALCOHOL; // BR-H01
    await prisma.taxGroup.upsert({ where: { name }, update: { forAlcohol }, create: { name, forAlcohol } });
  }
  const groupId = Object.fromEntries((await prisma.taxGroup.findMany()).map((g) => [g.name, g.id]));
  // Chỉ khởi tạo lịch trống, tránh khôi phục mức tương lai đã được quản ca xóa hoặc dời ngày.
  for (const group of [FOOD, ALCOHOL, SUGARY]) {
    const taxGroupId = groupId[group];
    if (await prisma.taxRate.findFirst({ where: { taxGroupId } })) continue;
    await prisma.taxRate.createMany({
      data: taxRates.filter((r) => r.group === group).map((r) => ({
        taxGroupId, rate: r.rate, validFrom: new Date(r.validFrom), validTo: r.validTo ? new Date(r.validTo) : null,
      })),
    });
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
        taxGroupId: groupId[m.alcohol ? ALCOHOL : m.sugary ? SUGARY : FOOD],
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
        phone: encryptPhone('0900000000', phoneKey),
        guestCount: 10,
        arrivalTime: tonight,
        note: 'Sinh nhật',
        tables: { create: [{ tableId: table.S01 }, { tableId: table.S02 }] },
      },
    });

    // Thêm các bàn khác đang có khách, tạo sau phiên A01 để test e2e vẫn lấy phiên A01 làm phiên đầu.
    // Phục vụ 03 giữ Sân vườn, phục vụ 04 giữ Vỉa hè; không gán Tầng 1 để không lẫn với bàn giao ca của phục vụ 01.
    for (const [u, a] of [['phucvu03', 'Sân vườn'], ['phucvu04', 'Vỉa hè']] as const) {
      await tx.shift.create({
        data: { staffId: acc[u], supervisorId: acc.quanca01, startedAt: minutesAgo(112), areas: { create: [{ areaId: area[a] }] } },
      });
    }
    for (const u of ['bep02', 'quaybia02']) {
      await tx.shift.create({ data: { staffId: acc[u], supervisorId: acc.quanca01, startedAt: minutesAgo(110) } });
    }
    type Live = { item: string; unit: string; qty: number; status: 'SENT' | 'IN_PROGRESS' | 'READY' | 'SERVED'; note?: string };
    const openTable = async (code: string, staff: string, guests: number, openedMin: number, sentLines: Live[], draft: Live[] = []) => {
      const s = await tx.serviceSession.create({
        data: {
          guestCount: guests,
          openedAt: minutesAgo(openedMin),
          qrToken: randomBytes(16).toString('base64url'),
          assignedStaffId: acc[staff],
          tables: { create: [{ tableId: table[code], attachedAt: minutesAgo(openedMin) }] },
        },
      });
      await tx.table.update({ where: { id: table[code] }, data: { status: 'OCCUPIED' } });
      if (sentLines.length) {
        const at = minutesAgo(openedMin - 3);
        const o = await tx.order.create({
          data: { sessionId: s.id, createdById: acc[staff], createdAt: at, requestKey: randomUUID(), sentAt: at, sentById: acc[staff] },
        });
        const ticket: Partial<Record<PrepStation, number>> = {};
        for (const l of sentLines) {
          const u = await unit(l.item, l.unit);
          const station = (await tx.menuItem.findUniqueOrThrow({ where: { id: u.menuItemId } })).station;
          ticket[station] ??= (await tx.prepTicket.create({ data: { orderId: o.id, station, createdAt: at, printCount: 1 } })).id;
          const done = l.status === 'READY' || l.status === 'SERVED';
          await tx.orderLine.create({
            data: {
              orderId: o.id, prepTicketId: ticket[station], saleUnitId: u.id, unitPrice: u.price, status: l.status, note: l.note,
              qtyOrdered: l.qty, qtySent: l.qty, qtyPrepared: done ? l.qty : 0, qtyServed: l.status === 'SERVED' ? l.qty : 0,
              readyAt: done ? minutesAgo(openedMin - 10) : null,
            },
          });
        }
      }
      if (draft.length) {
        const lines = [];
        for (const l of draft) {
          const u = await unit(l.item, l.unit);
          lines.push({ saleUnitId: u.id, unitPrice: u.price, qtyOrdered: l.qty });
        }
        await tx.order.create({ data: { sessionId: s.id, createdById: acc[staff], lines: { create: lines } } });
      }
    };
    // Nhóm 6 người ở sân vườn: đồ uống ra rồi, món nướng đang làm.
    await openTable('S05', 'phucvu03', 6, 25, [
      { item: 'Bia hơi', unit: 'ca', qty: 2, status: 'SERVED' },
      { item: 'Khăn lạnh', unit: 'cái', qty: 6, status: 'SERVED' },
      { item: 'Lạc luộc', unit: 'đĩa', qty: 1, status: 'SERVED' },
      { item: 'Chân gà nướng', unit: 'đĩa', qty: 2, status: 'IN_PROGRESS' },
      { item: 'Mực khô nướng', unit: 'con', qty: 1, status: 'SENT', note: 'nướng kỹ' },
    ]);
    // Ba người ngồi vỉa hè đã lâu, đồ ra đủ: dùng để thử kiểm đồ, tạm tính, thanh toán.
    await openTable('V02', 'phucvu04', 3, 95, [
      { item: 'Bia hơi', unit: 'cốc', qty: 9, status: 'SERVED' },
      { item: 'Khăn lạnh', unit: 'cái', qty: 3, status: 'SERVED' },
      { item: 'Nem chua Thanh Hóa', unit: 'chục', qty: 1, status: 'SERVED' },
      { item: 'Dưa chuột chẻ', unit: 'đĩa', qty: 1, status: 'SERVED' },
      { item: 'Đậu tẩm hành', unit: 'đĩa', qty: 1, status: 'SERVED' },
    ]);
    // Khách vừa ngồi, phục vụ đang ghi order chưa gửi.
    await openTable('V07', 'phucvu04', 2, 4, [], [
      { item: 'Bia hơi', unit: 'cốc', qty: 2, status: 'SENT' },
      { item: 'Lạc rang', unit: 'đĩa', qty: 1, status: 'SENT' },
    ]);

    // Thêm lượt đặt: tiệc công ty tầng 2 tối nay, bàn 4 người ngày mai.
    const at = (daysAhead: number, h: number, m = 0) => {
      const d = new Date(now);
      d.setDate(d.getDate() + daysAhead);
      d.setHours(h, m, 0, 0);
      if (daysAhead === 0 && d < now) d.setDate(d.getDate() + 1);
      return d;
    };
    await tx.reservation.create({
      data: { customerName: 'Chị Thu', phone: encryptPhone('0912345678', phoneKey), guestCount: 12, arrivalTime: at(0, 20), note: 'Liên hoan phòng kế toán',
        tables: { create: [{ tableId: table.B05 }] } },
    });
    await tx.reservation.create({
      data: { customerName: 'Anh Dũng', phone: encryptPhone('0987654321', phoneKey), guestCount: 4, arrivalTime: at(1, 18, 30), tables: { create: [{ tableId: table.A10 }] } },
    });
  });
  await seedHistory();
  return true;
}

// ---- Lịch sử 7 ngày trước: ca đã đóng, phiên đã thanh toán, chốt ca thu ngân ----
// Để báo cáo doanh thu, thuế (nhóm H) và đối soát ca có số liệu. Số giả nhưng cố định (PRNG có hạt giống),
// chạy lại seed trên CSDL mới ra cùng số. Không ghi nhật ký thao tác cho phần lịch sử.
async function seedHistory() {
  let seed = 20261208;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

  const acc = Object.fromEntries((await prisma.account.findMany()).map((a) => [a.username, a.id]));
  const areaRows = await prisma.area.findMany({ orderBy: { id: 'asc' }, include: { tables: { where: { status: { not: 'OUT_OF_SERVICE' } } } } });
  const units = await prisma.saleUnit.findMany({ include: { menuItem: true } });
  const u = (item: string, name: string) => units.find((x) => x.menuItem.name === item && x.name === name)!;
  const food = units.filter((x) => x.menuItem.station === 'KITCHEN' && x.menuItem.active && !x.menuItem.soldOut);
  const otherDrinks = ['Bia Hà Nội chai/chai', 'Bia Trúc Bạch chai/chai', 'Bia Heineken lon/lon', 'Trà đá/cốc', 'Coca-Cola/lon', 'Nước chanh/cốc', 'Nước suối/chai']
    .map((k) => u(...(k.split('/') as [string, string])));
  const waiters = ['phucvu01', 'phucvu02', 'phucvu03', 'phucvu04', 'phucvu05'];

  for (let daysAgo = 7; daysAgo >= 1; daysAgo--) {
    const day = new Date();
    day.setDate(day.getDate() - daysAgo);
    day.setHours(16, 0, 0, 0);
    const weekend = day.getDay() === 0 || day.getDay() === 5 || day.getDay() === 6;
    const end = addMin(day, 450); // 23:30
    const manager = acc[daysAgo % 2 ? 'quanca01' : 'quanca02'];
    const shift = (staff: string, areas: number[] = []) =>
      prisma.shift.create({
        data: { staffId: acc[staff], supervisorId: manager, startedAt: day, endedAt: end, status: 'CLOSED',
          areas: { create: areas.map((areaId) => ({ areaId, assignedAt: day })) } },
      });
    await shift(daysAgo % 2 ? 'quanca01' : 'quanca02');
    for (const s of ['bep01', 'bep02', daysAgo % 2 ? 'quaybia01' : 'quaybia02']) await shift(s);
    const cashierShift = await shift(daysAgo % 2 ? 'thungan01' : 'thungan02');
    const off = waiters[daysAgo % waiters.length]; // mỗi ngày một người nghỉ
    const onDuty = waiters.filter((w) => w !== off);
    const waiterOf: Record<number, number> = {};
    for (const [i, a] of areaRows.entries()) {
      await shift(onDuty[i], [a.id]);
      waiterOf[a.id] = acc[onDuty[i]];
    }

    let cash = 0;
    for (const a of areaRows) {
      for (const t of a.tables) {
        // Mỗi bàn 1–3 lượt khách từ 16:30 đến 23:00; cuối tuần đông hơn.
        let start = addMin(day, int(20, 120));
        for (let turn = 0; turn < (weekend ? 3 : 2) && rnd() < (weekend ? 0.9 : 0.75); turn++) {
          const stay = int(50, 150);
          const close = addMin(start, stay);
          if (close > addMin(end, -30)) break;
          const guests = int(2, t.capacity);
          const orders = [];
          for (let k = 0, at = addMin(start, 3); at < addMin(close, -20) && k < 3; k++, at = addMin(at, int(30, 50))) {
            const lines = [];
            const beer = rnd() < 0.3 && guests >= 4 ? { su: u('Bia hơi', 'ca'), qty: Math.ceil(guests / 3) } : { su: u('Bia hơi', 'cốc'), qty: guests * int(1, 2) };
            lines.push(beer);
            if (rnd() < 0.35) lines.push({ su: pick(otherDrinks), qty: int(1, guests) });
            if (k === 0) lines.push({ su: u('Khăn lạnh', 'cái'), qty: guests });
            for (let f = 0, n = k === 0 ? int(1, 3) : int(0, 2); f < n; f++) lines.push({ su: pick(food), qty: 1 });
            const byUnit = new Map<number, { su: (typeof units)[number]; qty: number }>();
            for (const l of lines) byUnit.set(l.su.id, { su: l.su, qty: (byUnit.get(l.su.id)?.qty ?? 0) + l.qty });
            orders.push({
              createdById: waiterOf[a.id], createdAt: at, sentAt: at, sentById: waiterOf[a.id], requestKey: randomUUID(),
              lines: { create: [...byUnit.values()].map(({ su, qty }) => ({
                saleUnitId: su.id, unitPrice: su.price, status: 'SERVED' as const, createdAt: at, readyAt: addMin(at, int(3, 20)),
                qtyOrdered: qty, qtySent: qty, qtyPrepared: qty, qtyServed: qty,
              })) },
            });
          }
          const session = await prisma.serviceSession.create({
            data: {
              guestCount: guests, openedAt: start, closedAt: close, status: 'CLOSED', qrToken: randomBytes(16).toString('base64url'),
              assignedStaffId: waiterOf[a.id], tables: { create: [{ tableId: t.id, attachedAt: start, detachedAt: close }] },
              orders: { create: orders },
            },
            include: { orders: { include: { lines: true } } },
          });
          const lines = session.orders.flatMap((o) => o.lines);
          const total = lines.reduce((sum, l) => sum + l.unitPrice * l.qtyServed, 0);
          const paidAt = addMin(close, -5);
          const transfer = rnd() < 0.4;
          const tendered = transfer ? null : Math.ceil(total / 50000) * 50000 + (rnd() < 0.3 ? 50000 : 0);
          if (!transfer) cash += total;
          await prisma.invoice.create({
            data: {
              code: `HD${session.id}N1`, sessionId: session.id, status: 'PAID', issuedAt: paidAt, createdAt: addMin(close, -10), basedOnLineVersion: 0,
              lines: { create: lines.map((l) => ({ orderLineId: l.id, quantity: l.qtyServed })) },
              payments: { create: [{
                shiftId: cashierShift.id, method: transfer ? 'BANK_TRANSFER' : 'CASH', amount: total, allocatedAmount: total, status: 'SUCCEEDED',
                tenderedAmount: tendered, changeAmount: tendered === null ? null : tendered - total, paidAt, requestKey: randomUUID(),
                reference: transfer ? `FT${session.id}${int(100000, 999999)}` : null,
              }] },
            },
          });
          start = addMin(close, int(10, 40));
        }
      }
    }
    // Thu ngân đếm tiền cuối ca; hôm thì khớp, hôm lệch vài chục nghìn có giải trình (BR-F07).
    const diff = daysAgo === 3 ? -20000 : daysAgo === 6 ? 10000 : 0;
    await prisma.cashClosing.create({
      data: { shiftId: cashierShift.id, countedCash: cash + diff, explanation: diff ? 'Thối nhầm cho khách bàn vỉa hè' : null,
        confirmedById: manager, createdAt: end },
    });
  }
}

await seedCatalog();
const createdOps = await seedOperations();
await prisma.$disconnect();
console.log(
  `Seed xong: ${accounts.length} tài khoản (mật khẩu ${process.env.SEED_PASSWORD ? '(SEED_PASSWORD)' : password}, ` +
    `PIN quản ca ${process.env.SEED_PIN ? '(SEED_PIN)' : supervisorPin}), ${params.length} tham số, ${tables.length} bàn, ${new Set(menu.map((m) => m.name)).size} món; ` +
    (createdOps ? 'đã tạo dữ liệu nghiệp vụ mẫu.' : 'dữ liệu nghiệp vụ mẫu đã có, bỏ qua.'),
);
