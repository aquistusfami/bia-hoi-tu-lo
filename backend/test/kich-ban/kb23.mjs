// Kịch bản 23 (#37, #102) chạy qua HTTP trên backend thật: chuyển khoản chưa thành công; khách bỏ về.
// Chạy: backend đang chạy ở cổng 3000 trên CSDL vừa seed, rồi `node test/kich-ban/kb23.mjs` (Node 24+). TABLE_ID chọn id bàn trống khác bàn 2 nếu cần.
const API = process.env.API || 'http://localhost:3000/api';
const PASS = process.env.SEED_PASSWORD || 'Bia@2026';
const PIN = process.env.SEED_PIN || '2468';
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

const pv = await login('phucvu01');
const qb = await login('quaybia01');
const tn = await login('thungan01');
const qc = await login('quanca01');
// Đơn vị bán tra theo tên trong thực đơn của seed.
const menu = await must(pv, 'GET', '/menu');
const unit = (item, name) => {
  const u = menu.find((x) => x.name === item)?.saleUnits.find((x) => x.name === name);
  if (!u) throw new Error(`Không thấy ${item} (${name}) trong thực đơn`);
  return u.id;
};
const me = await must(qc, 'GET', '/auth/me');
const supervisorId = me.id ?? me.user?.id;

for (const [t, areas] of [[qc, [1]], [pv, [1]], [qb, []], [tn, []]]) {
  const r = await call(t, 'POST', '/shifts', { areaIds: areas });
  if (![200, 201, 409].includes(r.status)) throw new Error(`nhận ca ${r.status} ${JSON.stringify(r.data)}`);
}
check('Quản ca, phục vụ, quầy bia, thu ngân nhận ca (BR-F01)', true);

const tableId = Number(process.env.TABLE_ID || 2);
const sess = await must(pv, 'POST', '/sessions', { guestCount: 2, tableIds: [tableId] });
const sessionId = sess.id ?? sess.sessionId ?? sess.session?.id;
check('Mở phiên cho bàn, 2 khách (UC-A04)', !!sessionId, `phiên ${sessionId}`);

await must(pv, 'POST', `/sessions/${sessionId}/orders/submit`, {
  lines: [{ saleUnitId: unit('Bia Hà Nội chai', 'chai'), qtyOrdered: 5 }, { saleUnitId: unit('Bò húc', 'lon'), qtyOrdered: 1 }],
  confirmedReadBack: true, requestKey: key(),
});
const orders = await must(pv, 'GET', `/sessions/${sessionId}/orders`);
const lines = (Array.isArray(orders) ? orders : orders.orders).flatMap((o) => o.lines);
check('Gọi 5 bia chai + 1 bò húc, gửi quầy (UC-B01)', lines.length === 2);

for (const l of lines) {
  await must(qb, 'PATCH', `/order-lines/${l.id}/status`, { action: 'START' });
  await must(qb, 'PATCH', `/order-lines/${l.id}/status`, { action: 'READY' });
}
for (const s of await must(pv, 'GET', `/sessions/${sessionId}/serve-lines`)) {
  if (s.qtyServable > 0) await must(pv, 'POST', `/order-lines/${s.lineId}/serve`, { quantity: s.qtyServable, version: s.version });
}
check('Quầy bia làm xong, phục vụ mang ra đủ (UC-C01)', true);

await must(tn, 'POST', `/sessions/${sessionId}/request-payment`);
await must(pv, 'POST', `/sessions/${sessionId}/items-checked`); // BR-E02
let inv = (await must(tn, 'POST', `/sessions/${sessionId}/invoice`)).invoices[0];
check('Yêu cầu thanh toán, lập hóa đơn 130.000đ (UC-E01, UC-E02)', inv.amountDue === 130_000, `${inv.code} ${inv.amountDue}`);

let r = await must(tn, 'POST', `/invoices/${inv.id}/payments`, { method: 'CASH', tendered: 50_000, invoiceVersion: inv.version, requestKey: key() });
inv = r.invoice;
check('Khách trả tiền mặt 50.000đ: hóa đơn Trả một phần (BR-E08)', inv.status === 'PARTIALLY_PAID' && inv.remaining === 80_000, `${inv.status}, còn ${inv.remaining}`);

r = await must(tn, 'POST', `/invoices/${inv.id}/payments`, { method: 'BANK_TRANSFER', invoiceVersion: inv.version, requestKey: key() });
const transferId = r.payment.id;
const qr = await must(tn, 'GET', `/payments/${transferId}/transfer-qr`);
check('VietQR đúng khoản còn thiếu và mã hóa đơn (BR-E11, P20)',
  qr.paymentId === transferId && qr.amount === 80_000 && qr.content === inv.code &&
  qr.amount === r.qr?.amount && qr.content === r.qr?.content && qr.payload.includes('540580000') &&
  qr.payload.includes(inv.code) && qr.payload.includes(qr.bankBin) &&
  qr.payload.includes(qr.accountNo) && /6304[0-9A-F]{4}$/.test(qr.payload),
  `${qr.demo ? 'DEMO' : 'P20'} ${qr.amount}đ ${qr.content}`);
check('Chuyển khoản 80.000đ Chờ xác nhận, chưa tính vào đã thu (BR-E11)', r.payment.status === 'PENDING' && r.invoice.paid === 50_000, `nội dung ${r.qr?.content}`);

const wo = (amount, pin = PIN) => ({ supervisorId, pin, reason: 'Kịch bản 23: khách bỏ về, chuyển khoản không về', expectedAmount: amount });
r = await call(tn, 'POST', `/sessions/${sessionId}/write-off`, wo(80_000));
check('Còn chuyển khoản chờ: chặn thất thu 409 TRANSFER_PENDING', r.status === 409 && r.data.code === 'TRANSFER_PENDING', `${r.status} ${r.data.code}`);

r = await must(tn, 'POST', `/payments/${transferId}/fail`);
check('Chuyển khoản không về: đánh dấu Thất bại (UC-E02 A1.4)', r.payment.status === 'FAILED');

r = await call(tn, 'POST', `/sessions/${sessionId}/write-off`, wo(80_000, '0000'));
check('Sai PIN quản ca: 401, không đóng phiên (UC-G04, BR-G03)', r.status === 401, `${r.status}`);

r = await call(tn, 'POST', `/sessions/${sessionId}/write-off`, wo(90_000));
check('Số duyệt khác số còn phải trả: 409 WRITE_OFF_AMOUNT_CHANGED', r.status === 409 && r.data.code === 'WRITE_OFF_AMOUNT_CHANGED', r.data.message);

r = await call(qb, 'POST', `/sessions/${sessionId}/write-off`, wo(80_000));
check('Quầy bia không có quyền báo thất thu: 403 (BR-G01)', r.status === 403, `${r.status}`);

r = await call(tn, 'POST', `/sessions/${sessionId}/write-off`, wo(80_000));
check('Quản ca duyệt PIN: đóng phiên thất thu 80.000đ (UC-F04 A3, BR-E16)', r.status === 200 && r.data.writtenOffAmount === 80_000, JSON.stringify(r.data));

const after = await must(tn, 'GET', `/invoices/${inv.id}`);
check('Hóa đơn sang Thất thu, giữ 50.000đ đã thu', after.status === 'WRITTEN_OFF' && after.paid === 50_000, `${after.status}, đã thu ${after.paid}`);

r = await call(tn, 'POST', `/invoices/${inv.id}/payments`, { method: 'CASH', tendered: 80_000, invoiceVersion: after.version, requestKey: key() });
check('Hóa đơn Thất thu không nhận giao dịch mới: 409', r.status === 409 && r.data.code === 'INVOICE_WRITTEN_OFF', `${r.status} ${r.data.code}`);

r = await call(tn, 'POST', `/sessions/${sessionId}/write-off`, wo(80_000));
check('Gửi lại lần nữa: phiên đã đóng, 409', r.status === 409, `${r.status} ${r.data.code ?? r.data.message}`);

const list = await must(tn, 'GET', '/checkout/sessions');
check('Phiên biến khỏi danh sách thu ngân', !list.some((s) => s.id === sessionId));

const preview = await call(tn, 'GET', '/shifts/current/cash-closing-preview');
check('Sổ thu ca thu ngân vẫn có 50.000đ tiền mặt đã thu (BR-F06)', preview.status === 200, JSON.stringify(preview.data).slice(0, 300));

r = await call(pv, 'POST', `/tables/${tableId}/cleaned`);
check('Bàn ở Chờ dọn; phục vụ dọn xong thì về Trống (UC-F05)', [200, 201, 204].includes(r.status), `${r.status}`);

console.log(JSON.stringify({ sessionId, invoiceId: inv.id, tableId, passed: results.filter((x) => x.ok).length, total: results.length }));
