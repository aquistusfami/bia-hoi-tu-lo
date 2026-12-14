// Mã QR chuyển khoản theo chuẩn VietQR của NAPAS (EMVCo QR thanh toán), BR-E11: ghi sẵn số tiền và nội dung là mã hóa đơn.
// Sinh chuỗi ở máy chủ, màn thu ngân tự vẽ QR, không gọi dịch vụ ngoài (máy chủ đặt tại quán, LAN).

/** P20 trong bảng param (prisma/seed.ts): tài khoản nhận chuyển khoản của quán. demo = true: tài khoản thử, chưa có tài khoản thật. */
export interface TransferAccountParam {
  bankBin: string; // mã BIN ngân hàng của NAPAS, 6 chữ số
  accountNo: string;
  accountName: string;
  demo: boolean;
}

export interface TransferQrInput {
  bankBin: string;
  accountNo: string;
  amount: number; // đồng, số nguyên dương
  content: string; // nội dung chuyển khoản = mã hóa đơn (BR-E11)
}

const tlv = (id: string, value: string) => {
  if (value.length > 99) throw new Error(`Trường ${id} quá 99 ký tự`);
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
};

/** CRC-16/CCITT-FALSE (đa thức 0x1021, khởi tạo 0xFFFF), như EMVCo yêu cầu cho trường 63. */
export function crc16(data: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(data)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Chuỗi VietQR động (có số tiền), chuyển nhanh 24/7 tới số tài khoản (QRIBFTTA). */
export function vietQrPayload({ bankBin, accountNo, amount, content }: TransferQrInput): string {
  if (!/^\d{6}$/.test(bankBin)) throw new Error('Mã BIN ngân hàng phải gồm 6 chữ số');
  if (!/^[0-9A-Za-z]{1,19}$/.test(accountNo)) throw new Error('Số tài khoản chỉ gồm chữ, số, tối đa 19 ký tự');
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Số tiền phải là số nguyên dương');
  if (!/^[0-9A-Za-z ]{1,25}$/.test(content)) throw new Error('Nội dung chuyển khoản chỉ gồm chữ không dấu, số, tối đa 25 ký tự');

  const beneficiary = tlv('00', bankBin) + tlv('01', accountNo);
  const merchant = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
  const body =
    tlv('00', '01') + // phiên bản định dạng
    tlv('01', '12') + // QR động: dùng một lần, có số tiền
    tlv('38', merchant) +
    tlv('53', '704') + // VND
    tlv('54', String(amount)) +
    tlv('58', 'VN') +
    tlv('62', tlv('08', content)) + // mục đích giao dịch = nội dung chuyển khoản
    '6304';
  return body + crc16(body);
}
