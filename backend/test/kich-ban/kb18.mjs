// Kịch bản 18 (#37) chạy qua HTTP trên backend thật: kiểm đồ và điều chỉnh trước khi tính tiền (BR-E01–E03, BR-E05).
// Chạy: backend đang chạy ở cổng 3000 trên CSDL vừa seed, rồi `node test/kich-ban/kb18.mjs` (Node 24+). TABLE_ID chọn bàn trống nếu cần.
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
const bep = await login('bep01');
const tn = await login('thungan01');
const qc = await login('quanca01');

// Đơn vị bán tra theo tên trong thực đơn của seed.
const menu = await must(pv, 'GET', '/menu');
const unit = (item, name) => {
  const u = menu.find((x) => x.name === item)?.saleUnits.find((x) => x.name === name);
  if (!u) throw new Error(`Không thấy ${item} (${name}) trong thực đơn`);
  return u.id;
};
const KET = unit('Bia Hà Nội chai', 'két'), TIGER = unit('Bia Tiger bạc', 'lon'), TRA_DA = unit('Trà đá', 'cốc');
const LAC = unit('Lạc rang', 'đĩa'), NEM = unit('Nem chua rán', 'đĩa'), LAC_GOI = unit('Lạc gói', 'gói');

for (const [t, areas] of [[qc, [1]], [pv, [1]], [qb, []], [bep, []], [tn, []]]) {
  const r = await call(t, 'POST', '/shifts', { areaIds: areas });
  if (![200, 201, 409].includes(r.status)) throw new Error(`nhận ca ${r.status} ${JSON.stringify(r.data)}`);
}
const onShift = [];
for (const t of [qc, pv, qb, bep, tn]) onShift.push(!!(await must(t, 'GET', '/shifts/current')).shift);
check('Năm vai trò nhận ca (BR-F01)', onShift.every(Boolean), onShift.map((x) => (x ? 'có ca' : 'chưa có ca')).join(', '));

const tableId = Number(process.env.TABLE_ID || 4);
const sess = await must(pv, 'POST', '/sessions', { guestCount: 4, tableIds: [tableId] });
const sessionId = sess.id ?? sess.sessionId ?? sess.session?.id;
check('Mở phiên cho bàn, 4 khách (UC-A04)', !!sessionId, `phiên ${sessionId}`);

const submit = (lines) =>
  must(pv, 'POST', `/sessions/${sessionId}/orders/submit`, { lines, confirmedReadBack: true, requestKey: key() });
const allLines = async () => {
  const orders = await must(pv, 'GET', `/sessions/${sessionId}/orders`);
  return (Array.isArray(orders) ? orders : orders.orders).flatMap((o) => o.lines);
};
const unitOf = (l) => l.saleUnitId ?? l.saleUnit?.id;

await submit([
  { saleUnitId: KET, qtyOrdered: 1 },
  { saleUnitId: TIGER, qtyOrdered: 4 },
  { saleUnitId: LAC, qtyOrdered: 1 },
  { saleUnitId: NEM, qtyOrdered: 1 },
]);
let lines = await allLines();
const lineOf = (u) => lines.find((l) => unitOf(l) === u);
check('Gọi 1 két bia, 4 lon Tiger, 1 lạc rang, 1 nem chua; gửi quầy, bếp (UC-B01)', lines.length === 4);

for (const [t, u] of [[qb, KET], [qb, TIGER], [bep, LAC]]) {
  await must(t, 'PATCH', `/order-lines/${lineOf(u).id}/status`, { action: 'START' });
  await must(t, 'PATCH', `/order-lines/${lineOf(u).id}/status`, { action: 'READY' });
}
const serveAll = async () => {
  for (const s of await must(pv, 'GET', `/sessions/${sessionId}/serve-lines`))
    if (s.qtyServable > 0) await must(pv, 'POST', `/order-lines/${s.lineId}/serve`, { quantity: s.qtyServable, version: s.version });
};
await serveAll();
lines = await allLines();
const st = (u) => lineOf(u)?.status;
check(
  'Quầy, bếp làm xong và mang ra bia, lạc; nem chua bếp chưa làm',
  [KET, TIGER, LAC].every((u) => st(u) === 'SERVED') && st(NEM) === 'SENT',
  `két ${st(KET)}, Tiger ${st(TIGER)}, lạc ${st(LAC)}, nem ${st(NEM)}`,
);

let r = await must(tn, 'POST', `/sessions/${sessionId}/request-payment`);
let list = await must(tn, 'GET', '/checkout/sessions');
let row = list.find((s) => s.id === sessionId || s.sessionId === sessionId);
check(
  'Yêu cầu thanh toán: phiên sang Chờ thanh toán, trả dòng chưa phục vụ (BR-E01)',
  row?.status === 'AWAITING_PAYMENT' && r.unserved.length === 1,
  `${row?.status}, chưa phục vụ: ${r.unserved.map((u) => `${u.qty} × ${u.item}`).join(', ')}`,
);

r = await call(pv, 'POST', `/sessions/${sessionId}/prebill`);
check('Còn món chưa phục vụ: chưa lập tạm tính, 409 UNSERVED_LINES (UC-E01 A1)', r.status === 409 && r.data.code === 'UNSERVED_LINES', r.data.message);

const nem = lineOf(NEM);
const created = await must(pv, 'POST', `/order-lines/${nem.id}/cancel-requests`, { quantity: 1, version: nem.version, reason: 'Khách đổi ý' });
await must(bep, 'POST', `/cancel-requests/${created[0].id}/station-response`, { stoppableQty: 1 }, [200, 201]);
r = await call(pv, 'POST', `/sessions/${sessionId}/prebill`);
check('Hủy nem chua chưa làm (bếp xác nhận dừng được, UC-C02): hết dòng chưa phục vụ, nhưng chưa kiểm đồ nên chưa lập được tạm tính, 409 ITEMS_NOT_CHECKED (BR-E02)', r.status === 409 && r.data.code === 'ITEMS_NOT_CHECKED', `${r.status} ${r.data.code ?? ''}`);
r = await call(tn, 'POST', `/sessions/${sessionId}/invoice`);
check('Chưa kiểm đồ: thu ngân cũng chưa lập được hóa đơn (BR-E02)', r.status === 409 && r.data.code === 'ITEMS_NOT_CHECKED', `${r.status} ${r.data.code ?? ''}`);

const returnable = await must(pv, 'GET', `/sessions/${sessionId}/returnable-lines`);
const ketR = returnable.find((l) => l.byBottle);
const tigerR = returnable.find((l) => l.returnable && !l.byBottle);
check(
  'Danh sách kiểm đồ có đủ két, lon, lạc rang; chỉ két (nhập theo chai) và lon trả được (BR-E02, BR-E04)',
  returnable.length === 3 && returnable.filter((l) => l.returnable).length === 2 && ketR?.maxReturn === 20 && tigerR?.maxReturn === 4,
  returnable.map((l) => `${l.menuItemName} ${l.saleUnitName}: tối đa ${l.maxReturn}`).join('; '),
);

r = await call(pv, 'POST', `/sessions/${sessionId}/return-requests`, { lines: [{ orderLineId: tigerR.lineId, quantity: 5, version: tigerR.version }] });
check('Ghi trả 5 lon khi khách chỉ được phục vụ 4: bị chặn (BR-C08)', r.status === 400 || r.status === 409, `${r.status} ${r.data.code ?? ''}`);

await must(pv, 'POST', `/sessions/${sessionId}/return-requests`, {
  lines: [
    { orderLineId: ketR.lineId, quantity: 5, version: ketR.version },
    { orderLineId: tigerR.lineId, quantity: 2, version: tigerR.version },
  ],
});
r = await call(pv, 'POST', `/sessions/${sessionId}/prebill`);
check('Ghi trả 5 chai trong két, 2 lon Tiger; quầy bia chưa xác nhận: 409 RETURN_PENDING (UC-E01 A5)', r.status === 409 && r.data.code === 'RETURN_PENDING', r.data.message);

r = await call(pv, 'POST', `/sessions/${sessionId}/items-checked`);
check('Quầy bia chưa xác nhận: chưa ghi được đã kiểm đồ, 409 RETURN_PENDING (BR-E02)', r.status === 409 && r.data.code === 'RETURN_PENDING', r.data.message);

r = await call(pv, 'GET', '/return-requests/pending');
check('Phục vụ không xác nhận đồ trả thay quầy bia: 403 (BR-G01)', r.status === 403, `${r.status}`);

const pending = (await must(qb, 'GET', '/return-requests/pending')).filter((p) => p.sessionId === sessionId);
for (const p of pending)
  await must(qb, 'POST', `/return-requests/${p.id}/confirm`, { confirmedQty: p.byBottle ? 5 : 1 });
check('Quầy bia nhận đủ 5 chai, nhưng chỉ thấy 1 lon (UC-E01 A4)', pending.length === 2);

r = await call(qb, 'POST', `/sessions/${sessionId}/items-checked`);
check('Quầy bia không ghi đã kiểm đồ thay phục vụ: 403 (BR-G01)', r.status === 403, `${r.status}`);
r = await call(tn, 'POST', `/sessions/${sessionId}/items-checked`);
check('Thu ngân tự ghi đã kiểm đồ, không có quản ca duyệt: 403 (BR-E02)', r.status === 403 && r.data.code === 'SUPERVISOR_REQUIRED', `${r.status} ${r.data.code ?? ''}`);
await must(pv, 'POST', `/sessions/${sessionId}/items-checked`);
r = await must(tn, 'POST', `/sessions/${sessionId}/request-payment`);
list = await must(tn, 'GET', '/checkout/sessions');
row = list.find((s) => s.id === sessionId);
check('Phục vụ kiểm đồ xong: thu ngân thấy đã kiểm, ai kiểm (BR-E02)', r.itemsChecked === true && !!row?.itemsCheckedBy, row?.itemsCheckedBy);

// Thành tiền: két 380.000 − 5 × 19.000 = 285.000; Tiger (4 − 1) × 32.000 = 96.000; lạc 20.000; nem đã hủy.
const pre1 = await must(pv, 'POST', `/sessions/${sessionId}/prebill`);
check(
  'Tạm tính theo số quầy xác nhận: 285.000 + 96.000 + 20.000 = 401.000đ (BR-E03, BR-E04)',
  pre1.amountDue === 401_000,
  `${pre1.amountDue}đ, thuế tham khảo ${pre1.taxLines.map((t) => `${t.rate ?? t.ratePercent}: ${t.taxAmount ?? t.tax}`).join(', ')}`,
);

r = await call(tn, 'POST', `/sessions/${sessionId}/prebill`);
const same = r.status === 200 && r.data.amountDue === pre1.amountDue && r.data.lineVersion === pre1.lineVersion;
check('Tạm tính chỉ để xem: lập lại cho cùng số, không đổi phiên bản dòng món', same, `phiên bản ${pre1.lineVersion}`);

const print = (t, lineVersion) => call(t, 'POST', `/sessions/${sessionId}/prebill/prints`, { lineVersion });
const prints = [await print(tn, pre1.lineVersion), await print(pv, pre1.lineVersion)];
check('In tạm tính hai lần, không cần quản ca duyệt: lần 1 rồi lần 2 (BR-E05)', prints.map((p) => p.data.printNo).join() === '1,2', prints.map((p) => `${p.status} lần ${p.data.printNo}`).join(', '));
r = await must(qc, 'GET', '/audit?action=PREBILL_PRINTED');
const logged = r.items.filter((a) => a.target === `session:${sessionId}`);
check('Nhật ký có đủ hai lần in và người in (BR-G05)', logged.length === 2, `${logged.length} dòng`);

await submit([{ saleUnitId: TRA_DA, qtyOrdered: 2 }, { saleUnitId: TIGER, qtyOrdered: 1 }, { saleUnitId: LAC_GOI, qtyOrdered: 4 }]);
list = await must(tn, 'GET', '/checkout/sessions');
row = list.find((s) => s.id === sessionId || s.sessionId === sessionId);
check('Khách gọi thêm 2 trà đá, 1 Tiger, 4 gói lạc: phiên về Đang phục vụ (BR-B01)', row?.status === 'SERVING', row?.status);
r = await print(tn, pre1.lineVersion);
check('Tạm tính cũ không in được nữa: 409 PREBILL_STALE (BR-E05)', r.status === 409 && r.data.code === 'PREBILL_STALE', r.data.message);

lines = await allLines();
for (const l of lines.filter((x) => x.status === 'SENT')) {
  await must(qb, 'PATCH', `/order-lines/${l.id}/status`, { action: 'START' });
  await must(qb, 'PATCH', `/order-lines/${l.id}/status`, { action: 'READY' });
}
await serveAll();
r = await must(tn, 'POST', `/sessions/${sessionId}/request-payment`);
check('Gọi thêm sau khi kiểm: phải kiểm đồ lại (BR-E02)', r.itemsChecked === false);
const again = await must(pv, 'GET', `/sessions/${sessionId}/returnable-lines`);
const tigers = again.filter((l) => l.menuItemName === 'Bia Tiger bạc');
check(
  'Tiger gọi hai lượt: danh sách kiểm đồ có giờ gửi và số lượng từng lượt, không có giá (BR-E02)',
  tigers.map((l) => l.qtyServed).join() === '4,1' && tigers[0].sentAt < tigers[1].sentAt && again.every((l) => !('price' in l || 'unitPrice' in l)),
  tigers.map((l) => `${l.sentAt} × ${l.qtyServed}`).join('; '),
);
const goi = again.find((l) => l.menuItemName === 'Lạc gói');
await must(pv, 'POST', `/sessions/${sessionId}/return-requests`, { lines: [{ orderLineId: goi.lineId, quantity: 3, version: goi.version }] });
const goiPending = (await must(qb, 'GET', '/return-requests/pending')).find((p) => p.sessionId === sessionId);
await must(qb, 'POST', `/return-requests/${goiPending.id}/confirm`, { confirmedQty: 3 });
check('Khách trả 3 gói lạc chưa bóc, quầy bia xác nhận (P07, BR-C08)', goi.returnable && goi.maxReturn === 4);
const supervisorId = (await must(tn, 'GET', '/accounts/supervisors?onDuty=true'))[0].id;
await must(tn, 'POST', `/sessions/${sessionId}/items-checked`, { supervisorId, pin: PIN });
check('Thu ngân kiểm hộ, quản ca duyệt bằng PIN: ghi được (BR-E02, UC-G04)', true);
const pre2 = await must(tn, 'POST', `/sessions/${sessionId}/prebill`);
check(
  'Phiếu tạm tính cũ hết hiệu lực: phiên bản dòng món đã tăng, tạm tính mới 401.000 + 10.000 + 32.000 + 5.000 = 448.000đ (BR-E05)',
  pre2.lineVersion > pre1.lineVersion && pre2.amountDue === 448_000,
  `phiên bản ${pre1.lineVersion} → ${pre2.lineVersion}, ${pre2.amountDue}đ`,
);

r = await print(tn, pre2.lineVersion);
check('In tạm tính mới: vẫn đếm tiếp trong phiên, lần 3 (BR-E05)', r.data.printNo === 3, `lần ${r.data.printNo}`);

const inv = (await must(tn, 'POST', `/sessions/${sessionId}/invoice`)).invoices[0];
check('Hóa đơn lập ra bằng tạm tính mới (UC-E02 bước 2)', inv.amountDue === pre2.amountDue, `${inv.code} ${inv.amountDue}đ`);

console.log(JSON.stringify({ sessionId, invoiceId: inv.id, tableId, passed: results.filter((x) => x.ok).length, total: results.length }));
