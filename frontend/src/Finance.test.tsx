// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Finance } from './Finance'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const api = vi.hoisted(() => vi.fn())
vi.mock('./api', () => ({ api, getToken: () => 'test' }))
vi.mock('./realtime', () => ({ useRealtimeEvent: vi.fn() }))

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  root = createRoot(host)
  const total = { grossAmount: 269000, taxAmount: 22199, netAmount: 246801, invoiceCount: 1 }
  api.mockReset().mockImplementation(async (path: string) => {
    if (path === '/tax-groups') return [{ id: 1, name: 'Đồ ăn' }, { id: 2, name: 'Bia' }]
    if (path === '/payments/excess') return [{ id: 400, invoice: { code: 'HD3' }, amount: 289000, excessAmount: 20000 }]
    if (path.startsWith('/reports/')) return {
      from: '2026-12-17', to: '2026-12-17', total,
      rows: [
        { taxGroupId: 1, rate: 8, invoiceCount: 1, grossAmount: 134000, netAmount: 124074, taxAmount: 9926 },
        { taxGroupId: 2, rate: 10, invoiceCount: 1, grossAmount: 135000, netAmount: 122727, taxAmount: 12273 },
      ],
    }
  })
})
afterEach(() => act(() => root.unmount()))

it('UC-H01: quản ca chưa nhận ca xem được báo cáo, một hóa đơn có hai nhóm chỉ tính một lần', async () => {
  await act(async () => root.render(<Finance onDuty={false} />))
  expect(host.textContent).not.toContain('Hoàn tiền dư')
  expect(host.querySelector('dl')?.textContent).toContain('Số hóa đơn1')
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2)
  expect(host.textContent).toContain('Đồ ăn')
})

it('BR-E09: yêu cầu mã, lý do và xác nhận. Chỉ bỏ khoản dư khi máy chủ ghi thành công', async () => {
  await act(async () => root.render(<Finance onDuty />))
  await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Hoàn tiền dư')!.click())
  const form = host.querySelector('form')!
  expect(form.checkValidity()).toBe(false)
  form.querySelector<HTMLInputElement>('[name=refundRef]')!.value = 'CK123'
  form.querySelector<HTMLInputElement>('[name=reason]')!.value = 'Trả khách'
  expect(form.checkValidity()).toBe(false)
  form.querySelector<HTMLInputElement>('[type=checkbox]')!.checked = true
  expect(form.checkValidity()).toBe(true)
  const submit = async () => act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true })) })
  api.mockRejectedValueOnce(new Error('Thử lại'))
  await submit()
  expect(host.querySelector('summary')?.textContent).toContain('20.000đ')
  await submit()
  expect(api).toHaveBeenLastCalledWith('/payments/400/refund-excess', {
    method: 'POST', body: JSON.stringify({ refundRef: 'CK123', reason: 'Trả khách' }),
  })
  expect(host.querySelector('summary')).toBeNull()
  expect(host.textContent).toContain('Mã CK123')
})
