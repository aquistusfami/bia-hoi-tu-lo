import { api } from './api'

// UC-E03: kiểu dữ liệu và thao tác không phải component, dùng chung cho SplitBill.tsx và PaymentPage.tsx.

export interface SessionInvoices<T> { invoices: T[]; settledTotal: number }
export interface SplitLine { orderLineId: number; name: string | null; quantity: number; unitPrice: number; amount: number }
export interface SplitInvoice {
  id: number
  version: number
  status: string
  splitMode: 'NONE' | 'BY_ITEM' | 'EQUAL' | 'BY_AMOUNT'
  lines: SplitLine[]
  splitPool?: SplitLine[]
  splitLocked?: boolean
  payments: { status: string }[]
}

/** Hóa đơn Mở chưa có giao dịch thành công hay chờ xác nhận: tách, gộp được (A3). */
export function splittable<T extends SplitInvoice>(invoices: T[]): T[] {
  if (invoices.some((i) => i.splitLocked ||
    ((i.splitMode === 'EQUAL' || i.splitMode === 'BY_AMOUNT') && (i.status === 'PAID' || i.status === 'PARTIALLY_PAID')))) return []
  const open = invoices.filter((i) => i.status === 'OPEN')
  return open.length && open.every((i) => i.payments.every((p) => p.status === 'FAILED')) ? open : []
}

/** UC-E03 A4: gộp các hóa đơn tách về một hóa đơn. */
export async function mergeInvoices<T extends SplitInvoice>(sessionId: number, invoices: T[]): Promise<SessionInvoices<T>> {
  return api<SessionInvoices<T>>(`/sessions/${sessionId}/invoices/merge`, {
    method: 'POST',
    body: JSON.stringify({ invoices: invoices.map(({ id, version }) => ({ id, version })) }),
  })
}

/**
 * UC-E03 A1 xem trước chia đều (BR-E07): mỗi hóa đơn làm tròn xuống 1.000đ, phần dư vào hóa đơn đầu.
 * Backend tính lại và là nguồn đúng; đây chỉ để thu ngân thấy trước số tiền.
 */
export function equalSplit(total: number, count: number): number[] {
  if (!Number.isInteger(count) || count < 2) throw new Error('Chia thành ít nhất 2 hóa đơn')
  const each = Math.floor(total / count / 1000) * 1000
  if (each <= 0) throw new Error(`Chia ${total.toLocaleString('vi-VN')}đ cho ${count} hóa đơn thì mỗi hóa đơn dưới 1.000đ; giảm số hóa đơn`)
  const out = new Array<number>(count).fill(each)
  out[0] += total - each * count
  return out
}

/** UC-E03 A2 xem trước theo số tiền: hóa đơn cuối nhận phần còn lại (BR-E07). */
export function amountSplit(total: number, amounts: number[]): number[] {
  if (!amounts.length) throw new Error('Nhập số tiền của ít nhất một hóa đơn')
  if (amounts.some((a) => !Number.isInteger(a) || a <= 0)) throw new Error('Mỗi hóa đơn phải có số tiền là số nguyên lớn hơn 0')
  const sum = amounts.reduce((s, a) => s + a, 0)
  if (sum >= total) throw new Error(`Các hóa đơn đã nhập ${sum.toLocaleString('vi-VN')}đ, phải nhỏ hơn tổng ${total.toLocaleString('vi-VN')}đ để hóa đơn cuối còn phần còn lại`)
  return [...amounts, total - sum]
}
