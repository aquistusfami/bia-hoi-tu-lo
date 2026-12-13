import { api } from './api'

// UC-E03: kiểu dữ liệu và thao tác không phải component, dùng chung cho SplitBill.tsx và PaymentPage.tsx.

export interface SplitLine { orderLineId: number; name: string | null; quantity: number; unitPrice: number; amount: number }
export interface SplitInvoice {
  id: number
  version: number
  status: string
  splitMode: 'NONE' | 'BY_ITEM' | 'EQUAL' | 'BY_AMOUNT'
  lines: SplitLine[]
  payments: { status: string }[]
}

/** Hóa đơn Mở chưa có giao dịch thành công hay chờ xác nhận: tách, gộp được (A3). */
export function splittable<T extends SplitInvoice>(invoices: T[]): T[] {
  const open = invoices.filter((i) => i.status === 'OPEN')
  return open.length && open.every((i) => i.payments.every((p) => p.status === 'FAILED')) ? open : []
}

/** UC-E03 A4: gộp các hóa đơn tách về một hóa đơn. */
export async function mergeInvoices<T extends SplitInvoice>(sessionId: number, invoices: T[]): Promise<T[]> {
  const r = await api<{ invoices: T[] }>(`/sessions/${sessionId}/invoices/merge`, {
    method: 'POST',
    body: JSON.stringify({ invoices: invoices.map(({ id, version }) => ({ id, version })) }),
  })
  return r.invoices
}
