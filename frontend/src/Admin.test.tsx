// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuditLog, Params } from './Admin'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const api = vi.hoisted(() => vi.fn())
vi.mock('./api', () => ({ api, roleName: {} }))

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  root = createRoot(host)
  api.mockReset()
})
afterEach(() => act(() => root.unmount()))

it('UC-G03: hiện nhãn theo nghiệp vụ và lưu đúng mã, đơn vị và kiểu số', async () => {
  const params = [{ code: 'P05', name: 'Giảm giá', value: { maxPercent: 5, maxAmount: 50000 } }]
  api.mockResolvedValue(params)
  await act(async () => root.render(<Params />))
  expect(host.textContent).toContain('Thu ngân và đối soát')
  expect(host.textContent).toContain('Giảm tối đa (%)')
  expect(host.textContent).not.toMatch(/P05|maxPercent|maxAmount/)
  async function enter(selector: string, value: string) {
    const input = host.querySelector<HTMLInputElement>(selector)!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    await act(async () => { input.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  await enter('input[type=number]', '6')
  await enter('[placeholder="Lý do"]', 'Thử giới hạn')
  await act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true })) })
  expect(api).toHaveBeenCalledWith('/params/P05', {
    method: 'PUT', body: JSON.stringify({ value: { maxPercent: 6, maxAmount: 50000 }, reason: 'Thử giới hạn' }),
  })
})

it('UC-G05: lọc bằng mã gốc khi chọn tên thao tác tiếng Việt', async () => {
  api.mockImplementation(async (path: string) => {
    if (path === '/audit/actions') return ['SESSION_WRITTEN_OFF']
    if (path === '/accounts') return []
    return { total: 1, pageSize: 20, items: [{ id: '1', at: new Date().toISOString(), action: 'SESSION_WRITTEN_OFF', target: 'session:12' }] }
  })
  await act(async () => root.render(<AuditLog shiftStart="2026-12-17T09:00:00Z" />))
  const select = host.querySelector<HTMLSelectElement>('[aria-label="Loại thao tác"]')!
  expect(select.options[1].text).toBe('Ghi thất thu')
  select.selectedIndex = 1
  await act(async () => { select.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(api.mock.calls.at(-1)?.[0]).toContain('action=SESSION_WRITTEN_OFF')
  expect(host.querySelector('tbody')?.textContent).toContain('Phiên 12')
})
