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

// ---- Tài khoản: nhân sự một quán bia hơi cỡ vừa (ca tối 4–5 phục vụ). ----
// Năm tài khoản 01 mang tên thành viên nhóm theo phần việc, còn lại là tên đặt thêm.
// Test e2e dùng username 01/02: giữ nguyên; phucvu02 không vào ca sẵn để thử nhận bàn giao (UC-F02).
const accounts: { username: string; fullName: string; role: Role; pin?: boolean }[] = [
  { username: 'phucvu01', fullName: 'Nguyễn Đăng Hiếu', role: 'PHUC_VU' },
  { username: 'phucvu02', fullName: 'Nguyễn Thị Hoài', role: 'PHUC_VU' },
  { username: 'phucvu03', fullName: 'Trịnh Đình Quyết', role: 'PHUC_VU' },
  { username: 'phucvu04', fullName: 'Hà Thị Nhàn', role: 'PHUC_VU' },
  { username: 'phucvu05', fullName: 'Cao Xuân Toản', role: 'PHUC_VU' },
  { username: 'bep01', fullName: 'Lê Thanh Mai', role: 'BEP' },
  { username: 'bep02', fullName: 'Nguyễn Thị Quý', role: 'BEP' },
  { username: 'quaybia01', fullName: 'Nguyễn Minh Trí', role: 'QUAY_BIA' },
  { username: 'quaybia02', fullName: 'Vi Văn Đạt', role: 'QUAY_BIA' },
  { username: 'thungan01', fullName: 'Phạm Thị Minh Thuý', role: 'THU_NGAN' },
  { username: 'thungan02', fullName: 'Đinh Thị Ngoan', role: 'THU_NGAN' },
  { username: 'quanca01', fullName: 'Nguyễn Văn Thế', role: 'QUAN_CA', pin: true }, // PIN để thử UC-G04
  { username: 'quanca02', fullName: 'Mai Thị Ngọc', role: 'QUAN_CA', pin: true },
];

// ---- Danh mục: khu vực, bàn ----
// Bia hơi Hà Nội: phần lớn khách ngồi tầng 1 và vỉa hè (bàn nhựa thấp), sân vườn cho nhóm, tầng 2 cho đặt tiệc.
// Bàn đánh số chạy như phiếu thật của quán ("sân - 60"), mỗi khu một dải số, mã duy nhất trong cả quán.
const areas = ['Tầng 1', 'Sân vườn', 'Tầng 2', 'Vỉa hè'];
const tables: { code: string; capacity: number; area: string; outOfService?: boolean }[] = [
  ...['1', '2', '3', '4', '5', '6'].map((code) => ({ code, capacity: 4, area: 'Tầng 1' })),
  ...['21', '22', '23', '24'].map((code) => ({ code, capacity: 6, area: 'Sân vườn' })),
  { code: '31', capacity: 8, area: 'Tầng 2' },
  { code: '32', capacity: 8, area: 'Tầng 2' },
  { code: '33', capacity: 10, area: 'Tầng 2' },
  { code: '34', capacity: 10, area: 'Tầng 2', outOfService: true },
  // Thêm sau các bàn cũ để id các bàn đầu không đổi (kịch bản test chọn bàn theo id).
  ...['7', '8', '9', '10', '11', '12'].map((code) => ({ code, capacity: 4, area: 'Tầng 1' })),
  ...['25', '26', '27', '28'].map((code) => ({ code, capacity: 6, area: 'Sân vườn' })),
  { code: '35', capacity: 12, area: 'Tầng 2' },
  { code: '36', capacity: 12, area: 'Tầng 2' },
  ...['41', '42', '43', '44', '45', '46', '47', '48', '49', '50'].map((code) => ({ code, capacity: 4, area: 'Vỉa hè' })),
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
// Tên món và giá theo thực đơn in của một chuỗi bia hơi ở Hà Nội (bản 24/07/2025, scribd.com/document/949239319)
// và hai hóa đơn tháng 4, 5/2026 (docs/01 mục 1). Nhóm tự đặt: bia Hà Nội chai và két (khớp ví dụ BR-E04), ca, tháp, lạc rang, khăn lạnh, trà đá.
const menu: { name: string; station: PrepStation; alcohol?: boolean; sugary?: boolean; quick?: boolean; soldOut?: boolean; active?: boolean; units: Unit[] }[] = [
  { name: 'Bia hơi', station: 'BAR', alcohol: true, quick: true, units: [{ name: 'cốc', price: 15000 }, { name: 'lít', price: 45000 }, { name: 'ca', price: 60000 }, { name: 'tháp', price: 130000 }] },
  {
    name: 'Bia Hà Nội chai', station: 'BAR', alcohol: true,
    units: [{ name: 'chai', price: 20000, returnable: true }, { name: 'két', price: 380000, bottlesPerUnit: 20, refundPerBottle: 19000, returnable: true }],
  },
  { name: 'Bia Hà Nội Light', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 26000, returnable: true }] },
  { name: 'Bia Trúc Bạch', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 35000, returnable: true }] },
  { name: 'Bia Heineken', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 35000, returnable: true }] },
  { name: 'Bia Sài Gòn Chill', station: 'BAR', alcohol: true, units: [{ name: 'lon', price: 30000, returnable: true }] },
  { name: 'Bia Tiger bạc', station: 'BAR', alcohol: true, units: [{ name: 'lon', price: 32000, returnable: true }] },
  { name: 'Vodka Men', station: 'BAR', alcohol: true, units: [{ name: 'chai nhỏ', price: 80000, returnable: true }, { name: 'chai to', price: 130000, returnable: true }] },
  { name: 'Rượu táo mèo', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 220000, returnable: true }] },
  { name: 'Rượu ba kích', station: 'BAR', alcohol: true, units: [{ name: 'chai', price: 240000, returnable: true }] },
  { name: 'Coca-Cola', station: 'BAR', sugary: true, units: [{ name: 'lon', price: 20000, returnable: true }] },
  { name: 'Fanta', station: 'BAR', sugary: true, units: [{ name: 'lon', price: 20000, returnable: true }] },
  { name: 'Bò húc', station: 'BAR', sugary: true, units: [{ name: 'lon', price: 30000, returnable: true }] },
  { name: 'Trà đá', station: 'BAR', quick: true, units: [{ name: 'cốc', price: 5000 }] },
  { name: 'Nước suối', station: 'BAR', quick: true, units: [{ name: 'chai', price: 10000, returnable: true }] },
  { name: 'Nước chanh', station: 'BAR', units: [{ name: 'cốc', price: 25000 }] },
  // Để sẵn trên bàn, tính tiền như món (BR-C11), chưa bóc thì trả được (P07).
  { name: 'Khăn lạnh', station: 'BAR', quick: true, units: [{ name: 'cái', price: 3000, returnable: true }] },
  { name: 'Lạc gói', station: 'BAR', quick: true, units: [{ name: 'gói', price: 5000, returnable: true }] },
  { name: 'Lạc rang', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 20000 }] },
  { name: 'Lạc luộc', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 20000 }] },
  { name: 'Nem chua', station: 'KITCHEN', quick: true, units: [{ name: 'quả', price: 5000 }] },
  { name: 'Nem bùi', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 50000 }] },
  { name: 'Dưa chuột chẻ', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 35000 }] },
  { name: 'Nem chua rán', station: 'KITCHEN', units: [{ name: 'đĩa', price: 60000 }] },
  { name: 'Mướp đắng ruốc', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 90000 }] },
  { name: 'Nộm sứa', station: 'KITCHEN', units: [{ name: 'đĩa', price: 100000 }] },
  { name: 'Nộm hoa chuối tai heo', station: 'KITCHEN', units: [{ name: 'đĩa', price: 100000 }] },
  { name: 'Mực khô nướng', station: 'KITCHEN', units: [{ name: 'con', price: 150000 }] },
  { name: 'Đậu rán', station: 'KITCHEN', quick: true, units: [{ name: 'đĩa', price: 60000 }] },
  { name: 'Đậu tẩm hành', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Đậu sốt cà chua', station: 'KITCHEN', units: [{ name: 'đĩa', price: 90000 }] },
  { name: 'Khoai tây chiên', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Khoai lang kén', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Ngô chiên', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Ngọn su xào', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Rau muống xào tỏi', station: 'KITCHEN', units: [{ name: 'đĩa', price: 60000 }] },
  { name: 'Rau cần xào tỏi', station: 'KITCHEN', units: [{ name: 'đĩa', price: 70000 }] },
  { name: 'Cải xanh luộc trứng', station: 'KITCHEN', units: [{ name: 'đĩa', price: 80000 }] },
  { name: 'Củ quả luộc kho quẹt', station: 'KITCHEN', units: [{ name: 'đĩa', price: 100000 }] },
  { name: 'Gà rang muối', station: 'KITCHEN', units: [{ name: 'nửa con', price: 280000 }, { name: 'cả con', price: 490000 }] },
  { name: 'Gà chiên mắm', station: 'KITCHEN', units: [{ name: 'nửa con', price: 280000 }, { name: 'cả con', price: 490000 }] },
  { name: 'Chân gà rút xương chiên sả ớt', station: 'KITCHEN', units: [{ name: 'đĩa', price: 240000 }] },
  { name: 'Chim câu quay', station: 'KITCHEN', units: [{ name: 'đĩa', price: 270000 }] },
  { name: 'Lợn quay', station: 'KITCHEN', units: [{ name: 'đĩa', price: 260000 }] },
  { name: 'Má đào lợn nướng', station: 'KITCHEN', units: [{ name: 'đĩa', price: 260000 }] },
  { name: 'Khấu đuôi chiên giòn', station: 'KITCHEN', units: [{ name: 'đĩa', price: 250000 }] },
  { name: 'Móng giò chiên', station: 'KITCHEN', units: [{ name: 'đĩa', price: 250000 }] },
  { name: 'Bò cuốn cải', station: 'KITCHEN', units: [{ name: 'đĩa', price: 250000 }] },
  { name: 'Bê tái chanh', station: 'KITCHEN', units: [{ name: 'đĩa', price: 260000 }] },
  { name: 'Trâu cháy tỏi', station: 'KITCHEN', units: [{ name: 'đĩa', price: 280000 }] },
  { name: 'Bắp trâu xào rau cần', station: 'KITCHEN', units: [{ name: 'đĩa', price: 260000 }] },
  { name: 'Dê tái chanh', station: 'KITCHEN', units: [{ name: 'đĩa', price: 280000 }] },
  { name: 'Dê xào lăn', station: 'KITCHEN', units: [{ name: 'đĩa', price: 280000 }] },
  { name: 'Mực trứng chiên', station: 'KITCHEN', units: [{ name: 'đĩa', price: 300000 }] },
  { name: 'Lẩu riêu cua bắp bò', station: 'KITCHEN', units: [{ name: 'nồi', price: 590000 }] },
  { name: 'Lẩu ếch', station: 'KITCHEN', units: [{ name: 'nồi', price: 490000 }] },
  { name: 'Lẩu gà nấm', station: 'KITCHEN', units: [{ name: 'nồi', price: 690000 }] },
  { name: 'Lẩu thập cẩm', station: 'KITCHEN', units: [{ name: 'nồi', price: 690000 }] },
  { name: 'Đậu sống nhúng lẩu', station: 'KITCHEN', units: [{ name: 'đĩa', price: 30000 }] },
  { name: 'Rau cải nhúng lẩu', station: 'KITCHEN', units: [{ name: 'đĩa', price: 35000 }] },
  { name: 'Cơm rang thập cẩm', station: 'KITCHEN', units: [{ name: 'đĩa', price: 80000 }] },
  { name: 'Mỳ xào rau cải', station: 'KITCHEN', units: [{ name: 'đĩa', price: 80000 }] },
  { name: 'Mỳ xào bò nấm', station: 'KITCHEN', units: [{ name: 'đĩa', price: 150000 }] },
  { name: 'Canh cua mồng tơi', station: 'KITCHEN', units: [{ name: 'bát', price: 80000 }] },
  { name: 'Tôm đồng nướng', station: 'KITCHEN', soldOut: true, units: [{ name: 'đĩa', price: 230000 }] }, // thử BR-B03
  { name: 'Hàu nướng mỡ hành', station: 'KITCHEN', active: false, units: [{ name: 'con', price: 30000 }] }, // ngừng bán
];

async function seedCatalog() {
  // Container chạy seed mỗi lần khởi động: CSDL đã có phiên thì giữ nguyên bàn và thực đơn của quán, không chèn thêm bản mẫu mới.
  const fresh = (await prisma.serviceSession.count()) === 0;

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
  for (const t of fresh ? tables : []) {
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

  for (const m of fresh ? menu : []) {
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

// ---- Một buổi tối đang đông khách ----
// Mỗi lượt gọi: [bao nhiêu phút trước, các món]. Bia gọi nhiều lượt nhỏ như phiếu tay của quán (16 lượt trong hơn 3 tiếng), món ăn dồn vào đầu bữa.
type Item = [item: string, unit: string, qty: number, extra?: { status?: 'SENT' | 'IN_PROGRESS' | 'READY' | 'SERVED'; served?: number; note?: string }];
type Party = {
  tables: string[]; staff: string; guests: number; opened: number; rounds: [minutesAgo: number, items: Item[]][];
  draft?: Item[]; status?: 'AWAITING_PAYMENT'; checked?: boolean; booked?: { name: string; phone: string; note?: string };
};
const beer = (qty: number, unit = 'cốc'): Item => ['Bia hơi', unit, qty];
const parties: Party[] = [
  // Bàn 1 đứng đầu và có đủ trạng thái món: các test e2e lấy phiên này làm phiên đầu tiên.
  {
    tables: ['1'], staff: 'phucvu01', guests: 4, opened: 82,
    rounds: [
      [80, [beer(4), ['Lạc rang', 'đĩa', 1], ['Khăn lạnh', 'cái', 4]]],
      [75, [['Đậu tẩm hành', 'đĩa', 1], ['Ngọn su xào', 'đĩa', 1]]],
      [61, [beer(4)]],
      [46, [beer(3), ['Nem chua rán', 'đĩa', 1]]],
      [31, [beer(4)]],
      [14, [['Gà rang muối', 'nửa con', 1, { status: 'IN_PROGRESS', note: 'chặt nhỏ' }]]],
      [9, [['Bia hơi', 'cốc', 4, { status: 'READY', served: 2 }]]], // phục vụ một phần (UC-C01 A1)
      [5, [['Cơm rang thập cẩm', 'đĩa', 1, { status: 'SENT', note: 'ít mỡ' }]]],
    ],
    draft: [['Trà đá', 'cốc', 2]],
  },
  { tables: ['3'], staff: 'phucvu01', guests: 2, opened: 36, rounds: [[34, [beer(2), ['Lạc luộc', 'đĩa', 1]]], [21, [beer(2), ['Dưa chuột chẻ', 'đĩa', 1]]], [7, [beer(1)]]] },
  {
    tables: ['6'], staff: 'phucvu01', guests: 4, opened: 128,
    rounds: [
      [125, [beer(4), ['Lạc gói', 'gói', 2], ['Khăn lạnh', 'cái', 4]]], [121, [['Bò cuốn cải', 'đĩa', 1], ['Khoai lang kén', 'đĩa', 1]]], [109, [beer(3)]], [97, [beer(4)]],
      [84, [beer(2), ['Coca-Cola', 'lon', 1]]], [70, [beer(3)]], [58, [beer(2), ['Lạc gói', 'gói', 2]]], [41, [beer(3)]], [27, [beer(2)]], [12, [beer(1), ['Mỳ xào rau cải', 'đĩa', 1, { note: 'cho xin thêm bát' }]]],
    ],
  },
  // Phục vụ đã kiểm đồ, chờ thu ngân ra tạm tính.
  {
    tables: ['9'], staff: 'phucvu01', guests: 3, opened: 143, status: 'AWAITING_PAYMENT', checked: true,
    rounds: [
      [141, [beer(3), ['Lạc rang', 'đĩa', 1], ['Khăn lạnh', 'cái', 3]]], [136, [['Lợn quay', 'đĩa', 1], ['Rau muống xào tỏi', 'đĩa', 1]]], [120, [beer(3)]], [104, [beer(2)]], [87, [beer(3)]],
      [69, [beer(2), ['Nem chua', 'quả', 5]]], [50, [beer(1)]], [33, [['Trà đá', 'cốc', 3]]],
    ],
  },
  { tables: ['12'], staff: 'phucvu01', guests: 2, opened: 4, rounds: [], draft: [beer(2), ['Lạc luộc', 'đĩa', 1]] },
  // Đoàn ngồi ghép hai bàn, uống theo lít.
  {
    tables: ['23', '24'], staff: 'phucvu03', guests: 11, opened: 172,
    rounds: [
      [169, [beer(5, 'lít'), ['Coca-Cola', 'lon', 2], ['Lạc rang', 'đĩa', 2], ['Khăn lạnh', 'cái', 11]]],
      [163, [['Trâu cháy tỏi', 'đĩa', 2], ['Đậu tẩm hành', 'đĩa', 2], ['Mướp đắng ruốc', 'đĩa', 1], ['Gà chiên mắm', 'cả con', 1]]],
      [148, [beer(3, 'lít')]], [131, [beer(4, 'lít')]], [118, [beer(2, 'lít'), ['Lạc rang', 'đĩa', 1]]], [101, [beer(3, 'lít')]], [96, [['Lẩu thập cẩm', 'nồi', 2]]],
      [80, [beer(3, 'lít')]], [77, [['Rau cải nhúng lẩu', 'đĩa', 2], ['Đậu sống nhúng lẩu', 'đĩa', 1]]], [55, [beer(2, 'lít')]], [34, [beer(3, 'lít')]], [13, [beer(2, 'lít')]],
      [10, [['Rau cải nhúng lẩu', 'đĩa', 1, { status: 'READY', served: 0 }]]],
    ],
  },
  {
    tables: ['25'], staff: 'phucvu03', guests: 6, opened: 64,
    rounds: [
      [61, [beer(3, 'lít'), ['Lạc luộc', 'đĩa', 1], ['Khăn lạnh', 'cái', 6]]], [57, [['Khấu đuôi chiên giòn', 'đĩa', 1], ['Cải xanh luộc trứng', 'đĩa', 1]]], [39, [beer(2, 'lít')]],
      [23, [['Chim câu quay', 'đĩa', 1, { status: 'IN_PROGRESS' }], ['Khoai tây chiên', 'đĩa', 1]]], [18, [beer(2, 'lít')]], // chim câu chờ quá P06 nên bếp thấy cảnh báo chậm
    ],
  },
  {
    tables: ['27'], staff: 'phucvu03', guests: 5, opened: 19,
    rounds: [[16, [beer(5), ['Lạc rang', 'đĩa', 1], ['Khăn lạnh', 'cái', 5]]], [11, [['Bê tái chanh', 'đĩa', 1, { status: 'IN_PROGRESS' }], ['Đậu rán', 'đĩa', 1, { status: 'IN_PROGRESS', note: 'mắm tôm để riêng' }], ['Lẩu ếch', 'nồi', 1, { status: 'SENT', note: 'ra sau cùng' }]]]],
  },
  {
    tables: ['32', '33'], staff: 'phucvu05', guests: 16, opened: 97, booked: { name: 'A Chung in ấn', phone: '0547310628', note: 'kê liền 2 bàn, xuất hđ công ty' },
    rounds: [
      [94, [beer(4, 'tháp'), ['Nước suối', 'chai', 4], ['Khăn lạnh', 'cái', 16], ['Lạc rang', 'đĩa', 3]]],
      [92, [['Dê tái chanh', 'đĩa', 2], ['Má đào lợn nướng', 'đĩa', 2], ['Nộm sứa', 'đĩa', 2], ['Ngô chiên', 'đĩa', 2], ['Củ quả luộc kho quẹt', 'đĩa', 2]]],
      [66, [beer(2, 'tháp')]], [52, [['Lẩu riêu cua bắp bò', 'nồi', 2]]], [38, [beer(2, 'tháp'), ['Fanta', 'lon', 2]]], [17, [beer(1, 'tháp')]],
      [6, [['Mỳ xào bò nấm', 'đĩa', 2, { status: 'SENT' }]]],
    ],
  },
  { tables: ['41'], staff: 'phucvu04', guests: 2, opened: 58, rounds: [[56, [beer(2), ['Lạc gói', 'gói', 1]]], [43, [beer(2), ['Nem chua', 'quả', 4]]], [29, [beer(1)]], [15, [beer(2)]]] },
  // Khách vừa gọi tính tiền, chưa kiểm đồ; còn gói lạc, khăn chưa bóc để thử trả (UC-E01).
  {
    tables: ['42'], staff: 'phucvu04', guests: 4, opened: 209, status: 'AWAITING_PAYMENT',
    rounds: [
      [207, [beer(2), ['Lạc gói', 'gói', 4], ['Khăn lạnh', 'cái', 4]]], [201, [['Móng giò chiên', 'đĩa', 1], ['Đậu tẩm hành', 'đĩa', 1]]], [195, [beer(2)]], [183, [beer(4)]], [170, [beer(3)]], [158, [beer(4)]], [147, [beer(2)]],
      [133, [beer(5), ['Bia Tiger bạc', 'lon', 2]]], [118, [beer(1)]], [105, [beer(3)]], [91, [beer(4)]], [77, [beer(1), ['Cơm rang thập cẩm', 'đĩa', 1]]], [60, [beer(3)]], [42, [beer(2)]], [36, [['Cơm rang thập cẩm', 'đĩa', 1]]],
    ],
  },
  { tables: ['43'], staff: 'phucvu04', guests: 3, opened: 73, rounds: [[71, [['Bia Hà Nội chai', 'chai', 6], ['Lạc luộc', 'đĩa', 1]]], [66, [['Chân gà rút xương chiên sả ớt', 'đĩa', 1, { note: 'ít cay' }]]], [30, [['Bia Hà Nội chai', 'chai', 4]]], [8, [['Mực khô nướng', 'con', 1, { status: 'IN_PROGRESS' }]]]] },
  { tables: ['45'], staff: 'phucvu04', guests: 4, opened: 27, rounds: [[25, [beer(4), ['Dưa chuột chẻ', 'đĩa', 1]]], [20, [['Bắp trâu xào rau cần', 'đĩa', 1, { status: 'READY', served: 0 }]]], [10, [beer(3)]]] },
];

// SĐT bịa, dùng đầu số 054 vì không thấy trong danh sách đầu số di động đang dùng, để khỏi trùng số của người thật.
const bookings: { name: string; phone: string; guests: number; day: number; hour: number; minute: number; tables: string[]; note?: string; status?: 'NO_SHOW' | 'CANCELLED' }[] = [
  { name: 'A Tùng', phone: '0542906173', guests: 10, day: 0, hour: 19, minute: 0, tables: ['21', '22'], note: '2 bàn sát nhau, có 3 cháu nhỏ' },
  { name: 'C Hạnh kế toán', phone: '0548125390', guests: 12, day: 0, hour: 19, minute: 45, tables: ['35'], note: 'đặt trước 2 lẩu gà nấm' },
  { name: 'A Phong', phone: '0543067842', guests: 4, day: 1, hour: 18, minute: 30, tables: ['10'], note: 'khách quen, xin bàn góc trong' },
  { name: 'Mạnh', phone: '0549650217', guests: 8, day: -1, hour: 18, minute: 30, tables: ['21', '22'], status: 'NO_SHOW' },
  { name: 'C Thủy', phone: '0541738095', guests: 11, day: -2, hour: 19, minute: 0, tables: ['35'], note: 'gọi lại báo hoãn', status: 'CANCELLED' },
];

async function seedOperations() {
  if ((await prisma.serviceSession.count()) > 0) return false;

  const acc = Object.fromEntries((await prisma.account.findMany()).map((a) => [a.username, a.id]));
  const area = Object.fromEntries((await prisma.area.findMany()).map((a) => [a.name, a.id]));
  const table = Object.fromEntries((await prisma.table.findMany()).map((t) => [t.code, t.id]));
  const units = await prisma.saleUnit.findMany({ include: { menuItem: true } });
  const unit = (item: string, name: string) => {
    const found = units.find((u) => u.menuItem.name === item && u.name === name);
    if (!found) throw new Error(`Thực đơn mẫu không có ${item} (${name})`);
    return found;
  };
  const now = new Date();
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

  await prisma.$transaction(async (tx) => {
    // Ca đang mở (BR-F01). Phục vụ 02 không vào ca sẵn để thử nhận bàn giao (UC-F02).
    const onDuty: [string, number, string?][] = [
      ['quanca01', 251], ['phucvu01', 238, 'Tầng 1'], ['phucvu03', 243, 'Sân vườn'], ['phucvu04', 236, 'Vỉa hè'], ['phucvu05', 229, 'Tầng 2'],
      ['bep01', 248], ['bep02', 240], ['quaybia01', 246], ['quaybia02', 231], ['thungan01', 242],
    ];
    for (const [u, m, a] of onDuty)
      await tx.shift.create({
        data: { staffId: acc[u], supervisorId: acc.quanca01, startedAt: minutesAgo(m), ...(a && { areas: { create: [{ areaId: area[a], assignedAt: minutesAgo(m) }] } }) },
      });

    for (const p of parties) {
      const booked = p.booked && await tx.reservation.create({
        data: {
          customerName: p.booked.name, phone: encryptPhone(p.booked.phone, phoneKey), note: p.booked.note, guestCount: p.guests, status: 'CHECKED_IN',
          arrivalTime: minutesAgo(p.opened + 5), createdAt: minutesAgo(p.opened + 1500), tables: { create: p.tables.map((code) => ({ tableId: table[code] })) },
        },
      });
      const session = await tx.serviceSession.create({
        data: {
          guestCount: p.guests, openedAt: minutesAgo(p.opened), status: p.status ?? 'SERVING', qrToken: randomBytes(16).toString('base64url'),
          assignedStaffId: acc[p.staff], reservationId: booked?.id,
          ...(p.checked && { itemsCheckedAt: minutesAgo(2), itemsCheckedById: acc[p.staff] }),
          tables: { create: p.tables.map((code) => ({ tableId: table[code], attachedAt: minutesAgo(p.opened) })) },
        },
      });
      await tx.table.updateMany({ where: { code: { in: p.tables } }, data: { status: 'OCCUPIED' } });
      for (const [m, items] of p.rounds) {
        const order = await tx.order.create({
          data: { sessionId: session.id, createdById: acc[p.staff], createdAt: minutesAgo(m + 1), requestKey: randomUUID(), sentAt: minutesAgo(m), sentById: acc[p.staff] },
        });
        const ticket: Partial<Record<PrepStation, number>> = {};
        for (const [item, name, qty, extra = {}] of items) {
          const u = unit(item, name);
          const { station } = u.menuItem;
          ticket[station] ??= (await tx.prepTicket.create({ data: { orderId: order.id, station, createdAt: minutesAgo(m), printCount: 1 } })).id;
          const status = extra.status ?? 'SERVED';
          const done = status === 'READY' || status === 'SERVED';
          await tx.orderLine.create({
            data: {
              orderId: order.id, prepTicketId: ticket[station], saleUnitId: u.id, unitPrice: u.price, status, note: extra.note, createdAt: minutesAgo(m + 1),
              qtyOrdered: qty, qtySent: qty, qtyPrepared: done ? qty : 0, qtyServed: extra.served ?? (status === 'SERVED' ? qty : 0),
              readyAt: done ? minutesAgo(Math.max(1, m - (station === 'BAR' ? 3 : 14))) : null,
            },
          });
        }
      }
      if (p.draft)
        await tx.order.create({
          data: {
            sessionId: session.id, createdById: acc[p.staff],
            lines: { create: p.draft.map(([item, name, qty]) => ({ saleUnitId: unit(item, name).id, unitPrice: unit(item, name).price, qtyOrdered: qty })) },
          },
        });
    }
    await tx.table.updateMany({ where: { code: { in: ['11', '46'] } }, data: { status: 'NEEDS_CLEANING' } }); // khách vừa về, chưa dọn

    for (const b of bookings) {
      const at = new Date(now);
      at.setDate(at.getDate() + b.day);
      at.setHours(b.hour, b.minute, 0, 0);
      if (b.day === 0 && at < now) at.setDate(at.getDate() + 1);
      await tx.reservation.create({
        data: {
          customerName: b.name, phone: encryptPhone(b.phone, phoneKey), guestCount: b.guests, arrivalTime: at, note: b.note, status: b.status ?? 'BOOKED',
          createdAt: new Date(Math.min(now.getTime(), at.getTime()) - 26 * 3_600_000), tables: { create: b.tables.map((code) => ({ tableId: table[code] })) },
        },
      });
    }
  }, { timeout: 60_000 });
  await seedHistory();
  return true;
}

// ---- Lịch sử 7 ngày trước: ca đã đóng, phiên đã thanh toán, chốt ca thu ngân ----
// Để báo cáo doanh thu, thuế (nhóm H) và đối soát ca có số liệu. Số do chương trình sinh, cố định theo hạt giống PRNG:
// bàn đông uống lâu hơn, bia gọi nhiều lượt nhỏ, vài món bán chạy chiếm phần lớn, có hôm vắng, có đồ trả và món hết giữa chừng.
// Không ghi nhật ký thao tác cho phần lịch sử.
const popular: [item: string, unit: string, weight: number][] = [
  ['Đậu tẩm hành', 'đĩa', 14], ['Khoai lang kén', 'đĩa', 5], ['Ngô chiên', 'đĩa', 7], ['Nem chua rán', 'đĩa', 8], ['Dưa chuột chẻ', 'đĩa', 5], ['Ngọn su xào', 'đĩa', 7], ['Rau muống xào tỏi', 'đĩa', 6],
  ['Cải xanh luộc trứng', 'đĩa', 3], ['Củ quả luộc kho quẹt', 'đĩa', 3], ['Mướp đắng ruốc', 'đĩa', 3], ['Nộm sứa', 'đĩa', 2], ['Nộm hoa chuối tai heo', 'đĩa', 2], ['Đậu rán', 'đĩa', 4], ['Nem bùi', 'đĩa', 2],
];
const mains: [item: string, unit: string, weight: number][] = [
  ['Gà rang muối', 'nửa con', 8], ['Gà chiên mắm', 'nửa con', 5], ['Gà rang muối', 'cả con', 2], ['Lợn quay', 'đĩa', 6], ['Trâu cháy tỏi', 'đĩa', 7], ['Bò cuốn cải', 'đĩa', 6], ['Móng giò chiên', 'đĩa', 5], ['Khấu đuôi chiên giòn', 'đĩa', 5],
  ['Chân gà rút xương chiên sả ớt', 'đĩa', 5], ['Má đào lợn nướng', 'đĩa', 4], ['Bắp trâu xào rau cần', 'đĩa', 3], ['Dê tái chanh', 'đĩa', 3], ['Bê tái chanh', 'đĩa', 3], ['Chim câu quay', 'đĩa', 2], ['Mực trứng chiên', 'đĩa', 2], ['Mực khô nướng', 'con', 4],
];
const hotpots: [item: string, unit: string, weight: number][] = [['Lẩu riêu cua bắp bò', 'nồi', 5], ['Lẩu ếch', 'nồi', 4], ['Lẩu thập cẩm', 'nồi', 2], ['Lẩu gà nấm', 'nồi', 2]];
const lateFood: [item: string, unit: string, weight: number][] = [['Cơm rang thập cẩm', 'đĩa', 6], ['Mỳ xào rau cải', 'đĩa', 4], ['Mỳ xào bò nấm', 'đĩa', 2], ['Canh cua mồng tơi', 'bát', 1]];
const bottled: [item: string, unit: string, weight: number][] = [['Bia Hà Nội chai', 'chai', 6], ['Bia Tiger bạc', 'lon', 4], ['Bia Trúc Bạch', 'chai', 2], ['Bia Heineken', 'chai', 2], ['Bia Sài Gòn Chill', 'lon', 1]];
const softDrinks: [item: string, unit: string, weight: number][] = [['Trà đá', 'cốc', 6], ['Coca-Cola', 'lon', 5], ['Nước suối', 'chai', 3], ['Bò húc', 'lon', 1], ['Nước chanh', 'cốc', 1]];

async function seedHistory() {
  let seed = 20261208;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

  const acc = Object.fromEntries((await prisma.account.findMany()).map((a) => [a.username, a.id]));
  const areaRows = await prisma.area.findMany({ orderBy: { id: 'asc' }, include: { tables: { where: { status: { not: 'OUT_OF_SERVICE' } } } } });
  const units = await prisma.saleUnit.findMany({ include: { menuItem: true } });
  type Unit = (typeof units)[number];
  const u = (item: string, name: string): Unit => units.find((x) => x.menuItem.name === item && x.name === name)!;
  const weighted = (list: [string, string, number][]) => {
    let r = rnd() * list.reduce((sum, [, , w]) => sum + w, 0);
    return u(...(list.find(([, , w]) => (r -= w) < 0) ?? list[0]).slice(0, 2) as [string, string]);
  };
  const waiters = ['phucvu01', 'phucvu02', 'phucvu03', 'phucvu04', 'phucvu05'];
  const fill: Record<string, number> = { 'Tầng 1': 0.9, 'Sân vườn': 0.7, 'Tầng 2': 0.35, 'Vỉa hè': 0.75 };
  const cashDiff = [0, 5000, 0, -85000, -10000, 0, 20000]; // chênh lệch cuối ca; quá P09 thì có giải trình (BR-F07)

  for (let daysAgo = 7; daysAgo >= 1; daysAgo--) {
    const day = new Date();
    day.setDate(day.getDate() - daysAgo);
    day.setHours(16, 0, 0, 0);
    const weekend = day.getDay() === 0 || day.getDay() === 5 || day.getDay() === 6;
    const busy = (weekend ? 1.1 : 0.75) * (daysAgo === 5 ? 0.5 : 0.85 + rnd() * 0.3); // một hôm mưa rét, vắng hẳn
    const end = addMin(day, 450); // 23:30
    const manager = acc[daysAgo % 2 ? 'quanca01' : 'quanca02'];
    const barStaff = acc[daysAgo % 2 ? 'quaybia01' : 'quaybia02'];
    const shift = (staff: string, areas: number[] = []) => {
      const startedAt = addMin(day, int(-12, 9));
      return prisma.shift.create({
        data: { staffId: acc[staff], supervisorId: manager, startedAt, endedAt: addMin(end, int(0, 25)), status: 'CLOSED',
          areas: { create: areas.map((areaId) => ({ areaId, assignedAt: startedAt })) } },
      });
    };
    await shift(daysAgo % 2 ? 'quanca01' : 'quanca02');
    for (const s of ['bep01', 'bep02', daysAgo % 2 ? 'quaybia01' : 'quaybia02']) await shift(s);
    const cashierShift = await shift(daysAgo % 2 ? 'thungan01' : 'thungan02');
    const off = waiters[daysAgo % waiters.length]; // mỗi ngày một người nghỉ
    const onDuty = waiters.filter((w) => w !== off);

    const visits: { tableId: number; staffId: number; start: Date; close: Date; guests: number }[] = [];
    for (const [i, a] of areaRows.entries()) {
      await shift(onDuty[i], [a.id]);
      for (const t of a.tables) {
        let start = addMin(day, 35 + Math.floor((rnd() + rnd()) * 95)); // đông nhất quanh 18h–18h30
        for (let turn = 0; turn < 3 && rnd() < fill[a.name] * busy * (turn ? 0.6 : 1); turn++) {
          const guests = t.capacity <= 4 ? pick([2, 2, 2, 3, 3, 4, 4, 4]) : int(Math.ceil(t.capacity / 2), t.capacity);
          const close = addMin(start, Math.min(245, 45 + guests * 11 + int(0, 95)));
          if (close > addMin(end, -10)) break;
          visits.push({ tableId: t.id, staffId: acc[onDuty[i]], start, close, guests });
          start = addMin(close, int(8, 35));
        }
      }
    }
    visits.sort((x, y) => x.start.getTime() - y.start.getTime()); // mã phiên, mã hóa đơn tăng theo giờ khách vào

    let cash = 0;
    for (const v of visits) {
      const { guests, start, close, staffId } = v;
      const stay = (close.getTime() - start.getTime()) / 60_000;
      const drinkers = guests >= 4 && rnd() < 0.45 ? guests - int(1, 2) : guests;
      const byLitre = drinkers >= 5 && rnd() < 0.7;
      const drink = rnd() < 0.1 ? weighted(bottled) : u('Bia hơi', byLitre ? pick(['lít', 'lít', 'lít', 'ca', 'tháp']) : 'cốc');
      const share = byLitre ? { lít: 0.45, ca: 0.35, tháp: 0.2 }[drink.name] ?? 1 : 1; // một lít cho hai, ba người
      const rounds: { at: Date; lines: [Unit, number][] }[] = [];
      const call = (at: Date, ...lines: [Unit, number][]) => rounds.push({ at, lines });

      for (let m = int(2, 5), k = 0; m < stay - 14; k++, m += int(8, 15) + Math.floor((m / stay) * 9) + (byLitre ? 6 : 0))
        call(addMin(start, m), [drink, Math.max(1, Math.round((k ? int(1, drinkers) : drinkers) * share))]); // càng khuya gọi càng thưa
      const first = rounds[0].lines;
      first.push([u(...pick([['Lạc rang', 'đĩa'], ['Lạc luộc', 'đĩa'], ['Lạc gói', 'gói']] as [string, string][])), Math.ceil(guests / 4)]);
      if (rnd() < 0.7) first.push([u('Khăn lạnh', 'cái'), guests]);
      if (guests > drinkers || rnd() < 0.15) first.push([weighted(softDrinks), Math.max(1, guests - drinkers)]);
      const food: [Unit, number][] = [];
      for (let f = 0; f < Math.max(1, Math.round(guests / 2.5)); f++) food.push([weighted(popular), 1]);
      for (let f = 0; f < Math.round(guests / 3.5) + (rnd() < 0.35 ? 1 : 0); f++) food.push([weighted(mains), 1]);
      call(addMin(start, int(4, 9)), ...food);
      if (guests >= 4 && stay > 90 && rnd() < 0.35) {
        const m = int(30, 55);
        call(addMin(start, m), [weighted(hotpots), guests >= 9 ? 2 : 1]);
        call(addMin(start, m + int(12, 25)), [u('Rau cải nhúng lẩu', 'đĩa'), int(1, 2)]);
      } else if (stay > 80 && rnd() < 0.5) call(addMin(start, Math.floor(stay * 0.65)), [weighted(lateFood), Math.ceil(guests / 4)]);
      if (stay > 70 && rnd() < 0.3) call(addMin(start, Math.floor(stay * 0.4)), [weighted(popular), 1]);

      const session = await prisma.serviceSession.create({
        data: {
          guestCount: guests, openedAt: start, closedAt: close, status: 'CLOSED', qrToken: randomBytes(16).toString('base64url'),
          assignedStaffId: staffId, tables: { create: [{ tableId: v.tableId, attachedAt: start, detachedAt: close }] }, prebillPrintCount: rnd() < 0.12 ? 2 : 1,
        },
      });
      const orders = await prisma.order.createManyAndReturn({
        data: rounds.sort((x, y) => x.at.getTime() - y.at.getTime()).map(({ at }) => ({ sessionId: session.id, createdById: staffId, createdAt: at, sentAt: at, sentById: staffId, requestKey: randomUUID() })),
      });
      const lines = await prisma.orderLine.createManyAndReturn({
        data: rounds.flatMap(({ at, lines: called }, i) => {
          const byUnit = new Map<Unit, number>(); // gọi trùng món trong một lượt thì cộng số lượng
          for (const [su, qty] of called) byUnit.set(su, (byUnit.get(su) ?? 0) + qty);
          return [...byUnit].map(([su, qty]) => {
            const bar = su.menuItem.station === 'BAR';
            const base = { orderId: orders[i].id, saleUnitId: su.id, unitPrice: su.price, createdAt: at, qtyOrdered: qty, qtySent: qty };
            if (!bar && qty === 1 && rnd() < 0.02) return { ...base, status: 'CANCELLED' as const, qtyCancelled: 1 }; // hết món
            const left = ['Lạc gói', 'Khăn lạnh', 'Bia Hà Nội chai', 'Bia Tiger bạc'].includes(su.menuItem.name) && qty > 1 && rnd() < 0.15 ? 1 : 0;
            return { ...base, status: 'SERVED' as const, qtyPrepared: qty, qtyServed: qty, qtyReturned: left, readyAt: addMin(at, bar ? int(1, 6) : int(6, 24)) };
          });
        }),
      });
      const bep = acc[pick(['bep01', 'bep02'])];
      for (const l of lines) {
        if (l.qtyCancelled)
          await prisma.cancelRequest.create({
            data: { orderLineId: l.id, quantity: 1, reason: 'Hết món', status: 'ACCEPTED', stoppableQty: 1, requestedById: staffId, confirmedById: bep, createdAt: addMin(l.createdAt, 4), resolvedAt: addMin(l.createdAt, 5) },
          });
        if (l.qtyReturned)
          await prisma.returnRequest.create({
            data: { orderLineId: l.id, quantity: l.qtyReturned, confirmedQty: l.qtyReturned, status: 'CONFIRMED', requestedById: staffId, confirmedById: barStaff, createdAt: addMin(close, -13), resolvedAt: addMin(close, -12) },
          });
      }

      const billed = lines.filter((l) => l.qtyServed > l.qtyReturned);
      const subtotal = billed.reduce((sum, l) => sum + l.unitPrice * (l.qtyServed - l.qtyReturned), 0);
      const discount = subtotal % 10000 && rnd() < 0.3 ? subtotal % 10000 : 0;
      const total = subtotal - discount;
      const paidAt = addMin(close, -int(2, 7));
      const transfer = rnd() < 0.65;
      const note = pick([50000, 100000, 100000, 500000]);
      const tendered = transfer ? null : Math.ceil(total / note) * note;
      if (!transfer) cash += total;
      await prisma.invoice.create({
        data: {
          code: `HD${session.id}N1`, sessionId: session.id, status: 'PAID', issuedAt: paidAt, createdAt: addMin(close, -10), basedOnLineVersion: 0,
          discountAmount: discount, discountReason: discount ? 'Bớt tiền lẻ' : null,
          lines: { create: billed.map((l) => ({ orderLineId: l.id, quantity: l.qtyServed - l.qtyReturned })) },
          payments: { create: [{
            shiftId: cashierShift.id, method: transfer ? 'BANK_TRANSFER' : 'CASH', amount: total, allocatedAmount: total, status: 'SUCCEEDED',
            tenderedAmount: tendered, changeAmount: tendered === null ? null : tendered - total, paidAt, requestKey: randomUUID(),
            reference: transfer ? `FT${session.id}${int(100000, 999999)}` : null,
          }] },
        },
      });
    }
    const diff = cashDiff[daysAgo % 7];
    await prisma.cashClosing.create({
      data: { shiftId: cashierShift.id, countedCash: cash + diff, explanation: diff < -50000 ? 'Thiếu 85k, nghi thối nhầm tờ 100 lúc đông, đã báo quản ca' : null,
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
