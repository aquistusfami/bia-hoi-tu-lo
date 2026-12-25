// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CancelPanel, StationCancelPanel } from './Cancel'
import { FloorPlan } from './Floor'
import { ReturnConfirmPanel, ReturnEntryPanel } from './Returns'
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
  document.body.appendChild(host) // form chỉ gửi được khi nằm trong trang
  root = createRoot(host)
  events.clear()
  api.mockReset()
})
afterEach(() => { act(() => { root.unmount() }); host.remove() })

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
  ['ghi đúng số đã chọn theo bản đang xem, trừ phần đã hủy sau khi làm xong', false],
  ['máy khác vừa ghi thì báo và tải lại, không báo đã mang (A5)', true],
])('UC-C01 BR-C01: %s', async (_, changed) => {
  const tables = [{ code: 'A02' }]
  // Làm xong 3, hủy 1: chỉ còn được mang 2.
  const beer = {
    id: 3, sessionId: 7, tables, menuItemName: 'Bia hơi', saleUnitName: 'cốc',
    qtyOrdered: 3, qtyCancelled: 1, qtyServed: 0, qtyReadyToServe: 3, version: 5, readyAt: null, note: null,
  }
  api.mockImplementation(async (path: string) => {
    if (path === '/ready-lines') return [beer]
    if (path === '/sessions/open') return [{ id: 7, tables }]
    if (changed) throw Object.assign(new Error('Dòng món vừa thay đổi'), { status: 409, code: 'LINE_CHANGED' })
    return {}
  })
  await act(async () => root.render(<ServeScreen areaIds={[1]} />))
  expect(host.textContent).toContain('2 × Bia hơi')
  const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
  expect(button('Thêm 1').disabled).toBe(true)
  await act(async () => button('Bớt 1').click())
  await act(async () => button('Đã mang 1 Bia hơi, Bàn A02').click())
  const calls = api.mock.calls.filter(([path]) => path === '/order-lines/3/serve')
  expect(calls).toHaveLength(1)
  expect(JSON.parse(calls[0][1].body)).toEqual({ quantity: 1, version: 5 })
  expect(host.textContent).toContain(changed ? 'vừa thay đổi' : 'Đã mang 1 × Bia hơi (cốc) ra Bàn A02')
  expect(host.textContent!.includes('Đã mang 1 × Bia hơi')).toBe(!changed)
})

it('UC-C01 BR-C01: đã chọn số thì bếp báo xong thêm không đổi số đang chọn', async () => {
  let beer = {
    id: 3, sessionId: 7, tables: [{ code: 'A02' }], menuItemName: 'Bia hơi', saleUnitName: 'cốc',
    qtyOrdered: 10, qtyCancelled: 0, qtyServed: 0, qtyReadyToServe: 5, version: 1, readyAt: null, note: null,
  }
  api.mockImplementation(async (path: string) => path === '/ready-lines' ? [beer] : [])
  await act(async () => root.render(<ServeScreen areaIds={[1]} />))
  for (let i = 0; i < 3; i++) await clickLabel('Bớt 1')
  expect(host.textContent).toContain('Đã mang 2')
  beer = { ...beer, qtyReadyToServe: 8 }
  await act(async () => { events.get('line.ready')!() })
  expect(host.textContent).toContain('8 × Bia hơi')
  expect(host.textContent).toContain('Đã mang 2')
  // Máy khác vừa mang 1: số đã chọn không nhảy thành 7.
  beer = { ...beer, qtyReadyToServe: 7, qtyServed: 1, version: 2 }
  await act(async () => { events.get('line.served')!() })
  expect(host.textContent).toContain('Đã mang 2')
})

it('NFR09: ô số xóa hết rồi gõ 2 thì ra 2, không thành 12', async () => {
  const beer = {
    id: 3, sessionId: 7, tables: [{ code: 'A02' }], menuItemName: 'Bia hơi', saleUnitName: 'cốc',
    qtyOrdered: 24, qtyCancelled: 0, qtyServed: 0, qtyReadyToServe: 24, version: 1, readyAt: null, note: null,
  }
  api.mockImplementation(async (path: string) => path === '/ready-lines' ? [beer] : [])
  await act(async () => root.render(<ServeScreen areaIds={[1]} />))
  const input = host.querySelector<HTMLInputElement>('input[type="number"]')!
  const type = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await type('')
  expect(input.value).toBe('')
  expect(input.form!.checkValidity()).toBe(false) // ô trống thì Enter không gửi
  expect(host.textContent).toContain('Đã mang 24')
  await type(input.value + '2')
  expect(input.value).toBe('2')
  expect(host.textContent).toContain('Đã mang 2')
})

const clickLabel = (label: string) => act(async () => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click())
const clickText = (text: string) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!.click())
const bodyOf = (path: string) => JSON.parse(api.mock.calls.find(([p]) => p === path)![1].body)
const cancelRow = { id: 9, orderLineId: 3, tables: ['A02'], menuItemName: 'Nem chua rán', saleUnitName: 'đĩa', quantity: 3, stoppableQty: null, unprepared: 2, reason: 'Khách đổi ý', status: 'PENDING', requestedBy: { id: 1, fullName: 'Lan' } }

it('UC-C02 A3: việc hỏi khách nằm trên danh sách món, yêu cầu chờ bếp nằm dưới', async () => {
  const line = { id: 5, status: 'SENT', qtyOrdered: 1, qtyServed: 0, qtyCancelled: 0, qtyReturned: 0, qtyWaived: 0, version: 1, replacesId: null, saleUnit: { name: 'cốc', menuItem: { name: 'Bia hơi' } } }
  api.mockImplementation(async (path: string) =>
    path === '/sessions/7/orders' ? { orders: [{ lines: [line] }] }
      : path === '/sessions/7/cancel-requests' ? [{ ...cancelRow, id: 8, menuItemName: 'Gà rang' }, { ...cancelRow, stoppableQty: 1 }] : [])
  await act(async () => root.render(<CancelPanel sessionId={7} />))
  const order = ['Nem chua rán', 'Bia hơi', 'Gà rang'].map((n) => host.textContent!.indexOf(n))
  expect(order.every((x) => x >= 0)).toBe(true)
  expect(order).toEqual([...order].sort((x, y) => x - y))
  await clickText('Khách vẫn hủy')
  expect(bodyOf('/cancel-requests/9/decision')).toEqual({ keep: false })
})

it('UC-C02 A2: bếp chỉ dừng được tối đa phần chưa làm', async () => {
  api.mockResolvedValue([cancelRow])
  await act(async () => root.render(<StationCancelPanel station="KITCHEN" />))
  expect(host.querySelector<HTMLButtonElement>('button[aria-label="Thêm 1"]')!.disabled).toBe(true)
  await clickLabel('Bớt 1')
  await clickText('Dừng được 1')
  expect(bodyOf('/cancel-requests/9/station-response')).toEqual({ stoppableQty: 1, finished: false })
})

it('UC-E01 BR-C08: gửi đúng số đồ trả đã chọn, đã chọn thì không bấm được "Đã kiểm đồ"', async () => {
  const line = { lineId: 3, menuItemName: 'Bia chai', saleUnitName: 'chai', returnable: true, byBottle: false, bottlesPerUnit: null, qtyServed: 4, qtyWaived: 0, qtyReturned: 0, bottlesReturned: 0, maxReturn: 4, version: 6, pending: null }
  api.mockResolvedValue([line])
  await act(async () => root.render(<ReturnEntryPanel tables={['A01']} sessionId={7} onChecked={vi.fn()} />))
  const none = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Đã kiểm đồ')!
  expect(none.disabled).toBe(false)
  await clickLabel('Thêm 1')
  await clickLabel('Thêm 1')
  expect(none.disabled).toBe(true)
  await clickText('Gửi quầy xác nhận')
  expect(bodyOf('/sessions/7/return-requests')).toEqual({ lines: [{ orderLineId: 3, quantity: 2, version: 6 }] })
})

it('BR-E02: quầy xác nhận xong thì tự ghi đã kiểm; có món mới thêm trong lúc chờ thì phải đọc lại cho khách', async () => {
  for (const [extra, marked] of [[[], 1], [[{ id: 9 }], 0]] as const) {
    const line = { lineId: 3, menuItemName: 'Bia chai', saleUnitName: 'chai', returnable: true, byBottle: false, bottlesPerUnit: null, qtyServed: 4, qtyWaived: 0, qtyReturned: 0, bottlesReturned: 0, maxReturn: 4, version: 6, lineVersion: 2, pending: null }
    let rows: unknown[] = [line]
    api.mockReset().mockImplementation(async (path: string) => (path.endsWith('/returnable-lines') ? rows : {}))
    await act(async () => root.render(<ReturnEntryPanel key={marked} tables={['A01']} sessionId={7} onChecked={vi.fn()} />))
    await clickLabel('Thêm 1')
    rows = [{ ...line, pending: { id: 1, quantity: 1, requestedBy: 'Lan', createdAt: '' } }]
    await clickText('Gửi quầy xác nhận')
    rows = [{ ...line, qtyReturned: 1, lineVersion: 4 }, ...extra.map((x) => ({ ...line, lineId: x.id, menuItemName: 'Nem' }))]
    await act(async () => events.get('return.resolved')!())
    expect(api.mock.calls.filter(([p]) => p === '/sessions/7/items-checked')).toHaveLength(marked)
  }
})

it('UC-E01 A4: quầy bia nhận ít hơn số ghi', async () => {
  api.mockResolvedValue([{ id: 4, sessionId: 7, tables: ['A02'], lineId: 3, menuItemName: 'Bia chai', saleUnitName: 'chai', byBottle: false, quantity: 2, requestedBy: 'Lan', createdAt: '2026-12-24T03:00:00Z' }])
  await act(async () => root.render(<ReturnConfirmPanel />))
  expect(host.textContent).toContain('Nhận đủ 2')
  await clickLabel('Bớt 1')
  await clickText('Chỉ nhận 1')
  expect(bodyOf('/return-requests/4/confirm')).toEqual({ confirmedQty: 1 })
})

it('UC-C02: bấm Đổi, hủy món trên thẻ còn món chờ thì phần hủy mở sẵn', async () => {
  const beer = {
    id: 3, sessionId: 7, tables: [{ code: 'A02' }], menuItemName: 'Bia hơi', saleUnitName: 'cốc',
    qtyOrdered: 2, qtyCancelled: 0, qtyServed: 0, qtyReadyToServe: 2, readyAt: null, note: null,
  }
  api.mockImplementation(async (path: string) => path === '/ready-lines' ? [beer] : [])
  await act(async () => root.render(<ServeScreen areaIds={[1]} />))
  const open = Array.from(host.querySelectorAll<HTMLButtonElement>('.ready-card button')).find((b) => b.textContent === 'Đổi, hủy món')!
  await act(async () => open.click())
  expect(host.querySelector<HTMLDetailsElement>('.incidents')!.open).toBe(true)
})

it('UC-E01 BR-C08: xóa trắng ô số trả rồi bấm gửi thì không gửi số cũ', async () => {
  const line = { lineId: 3, menuItemName: 'Bia Hà Nội', saleUnitName: 'két', returnable: true, byBottle: true, bottlesPerUnit: 20, qtyServed: 2, qtyWaived: 0, qtyReturned: 0, bottlesReturned: 0, maxReturn: 40, version: 6, pending: null }
  api.mockResolvedValue([line])
  const props = { sessionId: 7, tables: ['A02'], onChecked: vi.fn() }
  await act(async () => root.render(<ReturnEntryPanel {...props} />))
  const input = host.querySelector<HTMLInputElement>('input[type="number"]')!
  const type = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await type('12')
  await type('')
  await act(async () => { input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
  expect(input.value).toBe('')
  await clickText('Gửi quầy xác nhận')
  expect(api.mock.calls.some(([p]) => p === '/sessions/7/return-requests')).toBe(false)
  await clickLabel('Thêm 1')
  await clickText('Gửi quầy xác nhận')
  expect(bodyOf('/sessions/7/return-requests').lines[0].quantity).toBe(13)
})

it('NV21 BR-B08: màn Mang món, Sơ đồ bàn và Hủy món đều tải lại khi nhận line.ready_undone', async () => {
  // 1) ServeScreen
  const tables = [{ code: 'A02' }]
  const beer = { id: 3, sessionId: 7, tables, menuItemName: 'Bia hơi', saleUnitName: 'cốc', qtyOrdered: 2, qtyCancelled: 0, qtyServed: 0, qtyReadyToServe: 2, readyAt: null, note: null }
  let ready = [beer]
  api.mockImplementation(async (path: string) => path === '/ready-lines' ? ready : [{ id: 7, tables }])
  await act(async () => root.render(<ServeScreen areaIds={[1]} />))
  expect(host.textContent).toContain('Bia hơi')
  ready = []
  await act(async () => { events.get('line.ready_undone')!() })
  expect(host.textContent).not.toContain('Bia hơi')

  // 2) FloorPlan
  api.mockReset()
  events.clear()
  api.mockImplementation(async (path: string) => path === '/floor-plan' ? [{ id: 1, name: 'Sân', tables: [] }] : [])
  await act(async () => root.render(<FloorPlan areaIds={[1]} onChange={vi.fn()} onOpenSession={vi.fn()} />))
  api.mockClear()
  await act(async () => { events.get('line.ready_undone')!() })
  expect(api.mock.calls.some(([p]) => p === '/ready-lines')).toBe(true)

  // 3) CancelPanel
  api.mockReset()
  events.clear()
  api.mockImplementation(async (path: string) => path.endsWith('/orders') ? { orders: [] } : [])
  await act(async () => root.render(<CancelPanel sessionId={7} />))
  api.mockClear()
  await act(async () => { events.get('line.ready_undone')!() })
  expect(api.mock.calls.some(([p]) => p === '/sessions/7/orders')).toBe(true)
})
