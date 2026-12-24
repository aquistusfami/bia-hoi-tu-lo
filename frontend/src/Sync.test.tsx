// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ServeScreen } from './Serve'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ClosureStatus } from './Handover'
import { PaymentPage } from './PaymentPage'
import { QrTracking } from './QrTracking'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const api = vi.hoisted(() => vi.fn())
const events = vi.hoisted(() => new Map<string, (data?: unknown) => void>())
vi.mock('./api', () => ({ api, publicApi: api, ApiError: Error }))
vi.mock('./realtime', () => ({
  useRealtimeRooms: vi.fn(),
  useRealtimeEvent: (name: string, handler: () => void) => events.set(name, handler),
  useRealtimeStatus: () => 'connected',
  realtimeClient: { connectGuest: vi.fn(), disconnect: vi.fn() },
}))

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  root = createRoot(host)
  events.clear()
  api.mockReset()
})
afterEach(() => act(() => { root.unmount() }))

it('BR-B12: phản hồi về sau khi đóng phiên không khôi phục món hoặc trạng thái trực tuyến', async () => {
  const snapshot = { tables: [{ code: 'A01', area: 'Sân' }], lines: [] }
  api.mockResolvedValue(snapshot)
  await act(async () => root.render(<QrTracking token="guest" />))
  expect(host.textContent).toContain('A01')
  let resolve!: (r: unknown) => void
  api.mockReturnValueOnce(new Promise((done) => { resolve = done }))
  await act(async () => { events.get('order.sent')!() })
  await act(async () => { events.get('session.closed')!() })
  await act(async () => resolve(snapshot))
  expect(host.textContent).toContain('đã kết thúc')
  expect(host.textContent).not.toMatch(/A01|cập nhật trực tiếp/)
})

it('BR-E05: gọi thêm đúng bàn mới thu hồi nút in và thu tiền', async () => {
  const rows: Record<string, unknown> = {
    '/checkout/sessions': [{ id: 1, tables: ['A01'], status: 'AWAITING_PAYMENT', lineVersion: 3 }],
    '/sessions/1/request-payment': { unserved: [] },
    '/sessions/1/returnable-lines': [],
    '/sessions/1/prebill': { lines: [], remaining: 15000, amountDue: 15000, lineVersion: 3 },
  }
  api.mockImplementation(async (path: string) => rows[path])
  await act(async () => root.render(<PaymentPage canCollect isSupervisor={false} initialSessionId={1} />))
  await act(async () => { events.get('session.order_added')!({ sessionId: 2 }) })
  expect(host.textContent).toContain('In tạm tính')
  await act(async () => { events.get('session.order_added')!({ sessionId: 1 }) })
  expect(host.textContent).not.toMatch(/In tạm tính|15.000đ/)
  expect(host.textContent).toContain('Yêu cầu thanh toán')
})

it.each([
  ['CLOSED', 'ca đã đóng'],
  ['OPEN', 'Kiểm đếm và gửi lại'],
  ['HANDED_OVER', 'Bổ sung biên bản'],
])('BR-F03: máy gửi nhận trạng thái %s từ máy quản ca', async (status, message) => {
  const state = { status: 'HANDED_OVER', reason: null as string | null, handoverId: 3 }
  api.mockImplementation(async (path: string) => path.endsWith('closure') ? { ...state } : [])
  await act(async () => root.render(<ClosureStatus shiftId={2} onRecount={vi.fn()} />))
  expect(host.textContent).toContain('Chờ quản ca')
  state.status = status
  state.reason = status === 'CLOSED' ? null : 'Kiểm tra lại'
  await act(async () => { events.get('shift.changed')!() })
  expect(host.textContent).toContain(message)
  expect(host.textContent).not.toContain('Chờ quản ca')
})

it('UC-B04: gom phần chờ mang theo bàn và bỏ món đã mang khi cập nhật', async () => {
  const tables = [{ code: 'A02' }]
  const beer = { id: 3, sessionId: 7, tables, menuItemName: 'Bia hơi', saleUnitName: 'cốc', qtyOrdered: 2, qtyCancelled: 0, qtyServed: 0, qtyReadyToServe: 2, readyAt: null, note: null }
  const water = { ...beer, id: 4, menuItemName: 'Nước suối', saleUnitName: 'chai', qtyOrdered: 1, qtyReadyToServe: 1 }
  let lines = [beer, water]
  api.mockImplementation(async (path: string) => path === '/ready-lines' ? lines : [{ id: 7, tables }])
  await act(async () => root.render(<ServeScreen areaIds={[1]} />))
  expect(host.querySelectorAll('.ready-card')).toHaveLength(1)
  expect(host.textContent).toContain('Bàn A02 · 3 phần sẵn sàng')
  expect(host.textContent).toContain('2 × Bia hơi')
  let finish!: (rows: typeof lines) => void
  api.mockImplementationOnce(async () => [{ id: 7, tables }])
    .mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
  await act(async () => { events.get('line.ready')!() })
  const older = lines
  lines = [water]
  await act(async () => { events.get('line.served')!() })
  await act(async () => finish(older))
  expect(host.textContent).toContain('Bàn A02 · 1 phần sẵn sàng')
  expect(host.textContent).toContain('1 × Nước suối')
  expect(host.textContent).not.toContain('Bia hơi')
})

it.each([
  ['ghi đúng số đã chọn, trừ phần đã hủy sau khi làm xong', 2, 1],
  ['số phần vừa đổi trên máy khác thì không ghi', 1, 0],
])('UC-C01 BR-C01: %s', async (_, qtyServable, posts) => {
  const tables = [{ code: 'A02' }]
  // Làm xong 3, hủy 1: chỉ còn được mang 2.
  const beer = {
    id: 3, sessionId: 7, tables, menuItemName: 'Bia hơi', saleUnitName: 'cốc',
    qtyOrdered: 3, qtyCancelled: 1, qtyServed: 0, qtyReadyToServe: 3, readyAt: null, note: null,
  }
  api.mockImplementation(async (path: string) =>
    path === '/ready-lines' ? [beer]
      : path === '/sessions/7/serve-lines' ? [{ lineId: 3, qtyServable, version: 5 }]
        : path === '/sessions/open' ? [{ id: 7, tables }] : {})
  await act(async () => root.render(<ServeScreen areaIds={[1]} />))
  expect(host.textContent).toContain('2 × Bia hơi')
  const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  expect(button('Thêm 1').disabled).toBe(true)
  await act(async () => button('Bớt 1').click())
  await act(async () => button('Đã mang 1 Bia hơi').click())
  const calls = api.mock.calls.filter(([path]) => path === '/order-lines/3/serve')
  expect(calls).toHaveLength(posts)
  if (posts) expect(JSON.parse(calls[0][1].body)).toEqual({ quantity: 1, version: 5 })
  expect(host.textContent).toContain(posts ? 'Đã mang 1 × Bia hơi (cốc) ra Bàn A02' : 'vừa thay đổi')
})
