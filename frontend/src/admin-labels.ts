export const paramGroups: Record<string, string[]> = {
  'Đặt bàn': ['P01', 'P02', 'P03', 'P04', 'P12'],
  'Phục vụ': ['P06', 'P07'],
  'Thu ngân và đối soát': ['P05', 'P08', 'P09', 'P18', 'P20'],
  'Thiết bị và đăng nhập': ['P10', 'P11'],
  'Thuế và hóa đơn': ['P13', 'P14', 'P15', 'P16', 'P17', 'P19'],
}

export const fields: Record<string, string> = {
  minutes: 'Thời gian (phút)', days: 'Thời gian (ngày)', amount: 'Số tiền (đồng)',
  maxPercent: 'Giảm tối đa (%)', maxAmount: 'Giảm tối đa (đồng)', text: 'Nội dung',
  maxAttempts: 'Số lần thử tối đa', lockMinutes: 'Khóa trong (phút)', enabled: 'Áp dụng',
  method: 'Phương pháp', ratePercent: 'Tỷ lệ (%)', reductionPercent: 'Mức giảm (%)',
  reductionUntil: 'Giảm đến ngày', percent: 'Phụ thu (%)', name: 'Tên người bán',
  address: 'Địa chỉ', taxCode: 'Mã số thuế', bankBin: 'Mã ngân hàng (BIN)',
  accountNo: 'Số tài khoản', accountName: 'Chủ tài khoản', demo: 'Tài khoản thử nghiệm',
}

const actions: Record<string, string> = {
  EXCESS_REFUNDED: 'Ghi nhận hoàn tiền dư',
  ACCOUNT_CREATED: 'Tạo tài khoản', ACCOUNT_RESET: 'Đặt lại thông tin đăng nhập',
  ACCOUNT_STATUS_CHANGED: 'Đổi trạng thái tài khoản', ACCOUNT_UPDATED: 'Sửa tài khoản',
  ROLE_CHANGED: 'Đổi vai trò', LOGIN_FAILED: 'Đăng nhập thất bại', SUPERVISOR_PIN_FAILED: 'Sai PIN quản ca',
  PARAM_CHANGED: 'Đổi tham số', AREA_CREATED: 'Thêm khu vực', AREA_UPDATED: 'Sửa khu vực',
  TABLE_CREATED: 'Thêm bàn', TABLE_UPDATED: 'Sửa bàn', TABLE_CLEANED: 'Dọn bàn xong',
  RESERVATION_CANCELLED: 'Hủy đặt bàn', RESERVATION_CHECKED_IN: 'Nhận khách đặt bàn',
  RESERVATION_CREATED: 'Tạo lượt đặt', RESERVATION_EXTENDED: 'Gia hạn giữ bàn',
  RESERVATION_NO_SHOW: 'Khách đặt không đến', RESERVATION_UPDATED: 'Sửa lượt đặt',
  SESSION_MERGED: 'Gộp phiên', SESSION_TABLES_ATTACHED: 'Ghép bàn', SESSION_TABLE_TRANSFERRED: 'Chuyển bàn',
  READY_UNDONE: 'Báo xong nhầm, đưa món về Đang làm',
  MENU_AVAILABILITY_CHANGED: 'Đổi tình trạng còn món', MENU_ITEM_CREATED: 'Thêm món',
  MENU_ITEM_UPDATED: 'Sửa món', PRICE_UPDATED: 'Đổi giá bán', SALE_UNITS_UPDATED: 'Sửa đơn vị bán',
  CANCEL_APPROVED: 'Duyệt hủy món', CANCEL_CONFIRMED: 'Xác nhận hủy món', CANCEL_DENIED: 'Từ chối hủy món',
  CANCEL_ESCALATED: 'Chuyển quản ca duyệt hủy', CANCEL_KEPT: 'Giữ lại món', CANCEL_REQUESTED: 'Yêu cầu hủy món',
  ITEM_MISSERVED_TRANSFERRED: 'Chuyển món giao nhầm', ITEM_WAIVED: 'Miễn tiền món', LINE_LINKED: 'Liên kết món thay',
  ITEMS_CHECKED: 'Kiểm đồ xong', RETURN_CONFIRMED: 'Xác nhận trả đồ', RETURN_REQUESTED: 'Yêu cầu trả đồ', RETURN_WITHDRAWN: 'Rút yêu cầu trả đồ',
  INVOICE_DISCOUNTED: 'Giảm giá hóa đơn', INVOICE_DISCOUNT_REMOVED: 'Bỏ giảm giá',
  INVOICE_DISCARDED: 'Xóa hóa đơn không còn gì phải trả', INVOICE_MERGED: 'Gộp hóa đơn', INVOICE_OPENED: 'Mở hóa đơn', INVOICE_RECALCULATED: 'Tính lại hóa đơn',
  INVOICE_SPLIT: 'Tách hóa đơn', PAYMENT_REQUESTED: 'Yêu cầu thanh toán', PREBILL_PRINTED: 'In tạm tính', PAYMENT_RECORDED: 'Ghi nhận thanh toán',
  TRANSFER_CREATED: 'Tạo yêu cầu chuyển khoản', TRANSFER_CONFIRMED: 'Xác nhận chuyển khoản',
  TRANSFER_FAILED: 'Chuyển khoản thất bại', SESSION_WRITTEN_OFF: 'Ghi thất thu',
  CASH_CLOSING_SUBMITTED: 'Gửi chốt ca thu ngân', HANDOVER_ADDENDUM: 'Bổ sung bàn giao',
  HANDOVER_CONFIRMED: 'Xác nhận bàn giao', SHIFT_CLOSED: 'Duyệt kết thúc ca',
  SHIFT_CLOSURE_REJECTED: 'Từ chối kết thúc ca', SHIFT_HANDED_OVER: 'Bàn giao ca', SHIFT_RECEIVED: 'Nhận ca',
}

const targets: Record<string, string> = {
  session: 'Phiên', account: 'Tài khoản', area: 'Khu vực', table: 'Bàn', shift: 'Ca',
  payment: 'Giao dịch', invoice: 'Hóa đơn', reservation: 'Lượt đặt', param: 'Tham số',
  cancel_request: 'Yêu cầu hủy', handover: 'Bàn giao', order_line: 'Dòng món', menu_item: 'Món', tax_group: 'Nhóm thuế',
}

export const actionName = (code: string) => actions[code] ?? code
export function targetName(target: string | null) {
  if (!target) return '—'
  if (target.startsWith('P13:tax_group:')) return target.replace('P13:tax_group:', 'Nhóm thuế ')
  return target.replace(/^([a-z_]+):/, (prefix, key) => targets[key] ? targets[key] + ' ' : prefix)
}
