// Kịch bản 20 (#37, #34, #141) chạy qua HTTP trên backend thật: chia đều hoặc tách bill theo món (BR-E07, BR-H06).
// Chạy: backend đang chạy ở cổng 3000 trên CSDL vừa seed, rồi `node test/kich-ban/kb20.mjs` (Node 24+). TABLE_ID chọn bàn trống, API_URL đổi địa chỉ backend nếu cần.
// Phiên 1.000.000đ: đồ ăn 600.000 (2 mỳ xào bò nấm, 1 móng giò chiên, 10 trà đá), bia rượu 400.000 (20 chai bia Hà Nội) → tỷ lệ 6:4.
const API = process.env.API || 'http://localhost:3000/api';
const PASS = process.env.SEED_PASSWORD || 'Bia@2026';
let step = 0;
const results = [];

async function call(token, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
function check(name, ok, detail) {
  step++;
  results.push({ step, name, ok, detail });
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${String(step).padStart(2)}. ${name}${detail ? ` — ${detail}` : ''}`);
}
async function must(token, method, path, body, expect = [200, 201]) {
  const r = await call(token, method, path, body);
  if (!expect.includes(r.status)) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
const login = async (u) => (await must(null, 'POST', '/auth/login', { username: u, password: PASS })).accessToken;
const key = () => crypto.randomUUID();
const sum = (xs) => xs.reduce((s, x) => s + x, 0);
const refs = (invs) => invs.map((i) => ({ id: i.id, version: i.version }));
const amounts = (invs) => invs.map((i) => i.amountDue);

const pv = await login('phucvu01');
const qb = await login('quaybia01');
const bep = await login('bep01');
const tn = await login('thungan01');
const qc = await login('quanca01');

for (const [t, areas] of [[qc, [1]], [pv, [1]], [qb, []], [bep, []], [tn, []]]) {
  const r = await call(t, 'POST', '/shifts', { areaIds: areas });
  if (![200, 201, 409].includes(r.status)) throw new Error(`nhận ca ${r.status} ${JSON.stringify(r.data)}`);
}
check('Quản ca, phục vụ, quầy bia, bếp, thu ngân nhận ca', true);

// Đơn vị bán tra theo tên trong thực đơn của seed.
const menu = await must(pv, 'GET', '/menu');
const unit = (item, name) => {
  const m = menu.find((x) => x.name === item);
  const u = m?.saleUnits?.find((s) => s.name === name);
  if (!u) throw new Error(`Không thấy ${item} (${name}) trong thực đơn`);
  return { id: u.id, taxGroupId: m.taxGroupId };
};
const MY = unit('Mỳ xào bò nấm', 'đĩa');
const MONG = unit('Móng giò chiên', 'đĩa');
const TRA = unit('Trà đá', 'cốc');
const BIA = unit('Bia Hà Nội chai', 'chai');
const FOOD = MY.taxGroupId;
const ALCOHOL = BIA.taxGroupId;

const tableId = Number(process.env.TABLE_ID || 5);
const sess = await must(pv, 'POST', '/sessions', { guestCount: 3, tableIds: [tableId] });
const sessionId = sess.id ?? sess.sessionId ?? sess.session?.id;
check('Mở phiên cho bàn, 3 khách', !!sessionId, `phiên ${sessionId}, bàn ${tableId}`);

await must(pv, 'POST', `/sessions/${sessionId}/orders/submit`, {
  lines: [
    { saleUnitId: MY.id, qtyOrdered: 2 },
    { saleUnitId: MONG.id, qtyOrdered: 1 },
    { saleUnitId: TRA.id, qtyOrdered: 10 },
    { saleUnitId: BIA.id, qtyOrdered: 20 },
  ],
  confirmedReadBack: true, requestKey: key(),
});
const orders = await must(pv, 'GET', `/sessions/${sessionId}/orders`);
const lines = (Array.isArray(orders) ? orders : orders.orders).flatMap((o) => o.lines);
const unitOf = (l) => l.saleUnitId ?? l.saleUnit?.id;
const lineOf = (u) => lines.find((l) => unitOf(l) === u.id);
for (const [t, u] of [[bep, MY], [bep, MONG], [qb, TRA], [qb, BIA]]) {
  await must(t, 'PATCH', `/order-lines/${lineOf(u).id}/status`, { action: 'START' });
  await must(t, 'PATCH', `/order-lines/${lineOf(u).id}/status`, { action: 'READY' });
}
for (const s of await must(pv, 'GET', `/sessions/${sessionId}/serve-lines`))
  if (s.qtyServable > 0) await must(pv, 'POST', `/order-lines/${s.lineId}/serve`, { quantity: s.qtyServable, version: s.version });
check('Gọi 2 mỳ, 1 móng giò, 10 trà đá, 20 bia chai; bếp, quầy làm xong, phục vụ mang ra đủ', lines.length === 4);

await must(tn, 'POST', `/sessions/${sessionId}/request-payment`);
await must(pv, 'POST', `/sessions/${sessionId}/items-checked`); // BR-E02
let invs = (await must(tn, 'POST', `/sessions/${sessionId}/invoice`)).invoices;
check('Yêu cầu thanh toán, lập 1 hóa đơn 1.000.000đ', invs.length === 1 && invs[0].amountDue === 1_000_000, `${invs[0].code} ${invs[0].amountDue}`);

// --- Tách theo món: hóa đơn 2 nhận móng giò và 10 chai bia; phần chưa gán (mỳ, trà đá, 10 bia) ở hóa đơn đầu.
invs = (await must(tn, 'POST', `/sessions/${sessionId}/invoices/split`, {
  invoices: refs(invs),
  mode: 'BY_ITEM',
  parts: [[], [{ orderLineId: lineOf(MONG).id, quantity: 1 }, { orderLineId: lineOf(BIA).id, quantity: 10 }]], // hóa đơn đầu để trống: nhận phần chưa gán
})).invoices;
check('Tách theo món: hóa đơn 2 có móng giò + 10 bia; tổng vẫn 1.000.000đ (BR-E07)',
  invs.length === 2 && invs[0].amountDue === 550_000 && invs[1].amountDue === 450_000 && sum(amounts(invs)) === 1_000_000,
  amounts(invs).join(' + '));
const qtyOf = (inv, u) => inv.lines.find((l) => l.orderLineId === lineOf(u).id)?.quantity ?? 0;
check('Mỗi đơn vị thuộc đúng một hóa đơn: bia 10 + 10, móng giò 0 + 1',
  qtyOf(invs[0], BIA) === 10 && qtyOf(invs[1], BIA) === 10 &&
  qtyOf(invs[0], MONG) === 0 && qtyOf(invs[1], MONG) === 1 &&
  qtyOf(invs[0], MY) === 2 && qtyOf(invs[1], MY) === 0 &&
  qtyOf(invs[0], TRA) === 10 && qtyOf(invs[1], TRA) === 0);

let r = await call(tn, 'POST', `/sessions/${sessionId}/invoices/split`, {
  invoices: refs(invs), mode: 'BY_ITEM',
  parts: [[], [{ orderLineId: lineOf(BIA).id, quantity: 21 }]],
});
check('Gán 21 chai bia trong khi chỉ có 20 bị từ chối', r.status === 400 && r.data?.code === 'INVALID_SPLIT_QUANTITY', `${r.status} ${r.data?.code ?? ''}`);

invs = (await must(tn, 'POST', `/sessions/${sessionId}/invoices/merge`, { invoices: refs(invs) })).invoices;
check('Gộp lại một hóa đơn 1.000.000đ', invs.length === 1 && invs[0].amountDue === 1_000_000 && invs[0].splitMode === 'NONE');

// --- Theo số tiền: 300.000 và 200.000, hóa đơn cuối nhận phần còn lại.
invs = (await must(tn, 'POST', `/sessions/${sessionId}/invoices/split`, { invoices: refs(invs), mode: 'BY_AMOUNT', amounts: [300_000, 200_000] })).invoices;
check('Theo số tiền 300.000 + 200.000: hóa đơn cuối nhận 500.000đ',
  invs.length === 3 && amounts(invs).join() === '300000,200000,500000' && invs.every((i) => i.splitMode === 'BY_AMOUNT'),
  amounts(invs).join(' + '));
r = await call(tn, 'POST', `/sessions/${sessionId}/invoices/split`, { invoices: refs(invs), mode: 'BY_AMOUNT', amounts: [600_000, 400_000] });
check('Số tiền nhập bằng cả tổng (hóa đơn cuối 0đ) bị từ chối', r.status === 400 && r.data?.code === 'INVALID_SPLIT_AMOUNT', `${r.status} ${r.data?.code ?? ''}`);
invs = (await must(tn, 'POST', `/sessions/${sessionId}/invoices/merge`, { invoices: refs(invs) })).invoices;

// --- Chia đều 3: làm tròn xuống 1.000đ, phần dư vào hóa đơn đầu.
invs = (await must(tn, 'POST', `/sessions/${sessionId}/invoices/split`, { invoices: refs(invs), mode: 'EQUAL', count: 3 })).invoices;
check('Chia đều 3: 334.000 + 333.000 + 333.000 = 1.000.000đ',
  amounts(invs).join() === '334000,333000,333000' && invs.every((i) => i.splitMode === 'EQUAL'),
  amounts(invs).join(' + '));

// BR-H06: chỉ đối chiếu phần doanh thu tăng thêm sau ba lần thu.
const day = new Date().toLocaleDateString('sv-SE');
const report = () => must(qc, 'GET', `/reports/revenue-by-tax?from=${day}&to=${day}&format=json`);
const before = await report();

// Khách 1 trả tiền mặt: thuế phân bổ theo tỷ lệ nhóm thuế của phiên (6:4).
r = await must(tn, 'POST', `/invoices/${invs[0].id}/payments`, { method: 'CASH', tendered: 334_000, invoiceVersion: invs[0].version, requestKey: key() });
const tax = r.invoice.taxLines ?? [];
const g = (id) => tax.find((t) => t.taxGroupId === id)?.taxableAmount ?? 0;
check('Hóa đơn 1 Đã thanh toán; thuế chia đồ ăn 200.400 / bia rượu 133.600 theo tỷ lệ 6:4 (BR-H06)',
  r.invoice.status === 'PAID' && g(FOOD) + g(ALCOHOL) === 334_000 && Math.abs(g(FOOD) - 200_400) <= 1,
  tax.map((t) => `nhóm ${t.taxGroupId} ${t.rate}%: ${t.taxableAmount}, thuế ${t.taxAmount}`).join('; '));

const openInvoices = async () => (await must(tn, 'POST', `/sessions/${sessionId}/invoice`)).invoices;
const list = await openInvoices();
r = await call(tn, 'POST', `/sessions/${sessionId}/invoices/merge`, { invoices: refs(list) });
const remaining = await openInvoices();
check('Đã thu hóa đơn chia: gộp lại bị từ chối, hai hóa đơn còn lại giữ nguyên',
  r.status === 409 && r.data?.code === 'INVOICE_HAS_PAYMENT' &&
  amounts(remaining).join() === '333000,333000' &&
  remaining.every((i) => i.splitMode === 'EQUAL' && list.some((old) => old.id === i.id && old.version === i.version)), `${r.status} ${r.data?.code ?? ''}`);

for (const i of remaining) {
  const p = await must(tn, 'POST', `/invoices/${i.id}/payments`, { method: 'CASH', tendered: 333_000, invoiceVersion: i.version, requestKey: key() });
  if (p.invoice.status !== 'PAID') throw new Error(`hóa đơn ${i.code} chưa Đã thanh toán`);
}
const after = await must(tn, 'GET', '/checkout/sessions');
const still = (Array.isArray(after) ? after : after.sessions ?? []).some((s) => (s.id ?? s.sessionId) === sessionId);
check('Thu đủ hai hóa đơn còn lại: phiên Đã thanh toán, rời danh sách chờ thu', !still);

const rep = await report();
const count = rep.total.invoiceCount - before.total.invoiceCount;
const gross = rep.total.grossAmount - before.total.grossAmount;
const groupGross = (data, id) => sum(data.rows.filter((row) => row.taxGroupId === id).map((row) => row.grossAmount));
const added = (id) => groupGross(rep, id) - groupGross(before, id);
check('Doanh thu tăng 3 hóa đơn, 600.000đ đồ ăn và 400.000đ bia rượu',
  count === 3 && gross === 1_000_000 && added(FOOD) === 600_000 && added(ALCOHOL) === 400_000,
  `tăng ${count} hóa đơn, ${gross}đ (đồ ăn ${added(FOOD)}đ, bia rượu ${added(ALCOHOL)}đ)`);

const passed = results.filter((x) => x.ok).length;
console.log(JSON.stringify({ sessionId, tableId, passed, total: results.length }));
if (passed !== results.length) process.exit(1);
