// @vitest-environment jsdom
// UC-D02: ghép thêm bàn và gộp phiên từ sơ đồ bàn.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FloorPlan } from './Floor'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }))

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>()
  return { ...actual, api: apiMock }
})

vi.mock('./realtime', () => ({ useRealtimeEvent: vi.fn() }))

const openedAt = new Date().toISOString()
const plan = [
  {
    id: 1,
    name: 'Tầng 1',
    tables: [
      { id: 1, code: 'A1', capacity: 4, status: 'OCCUPIED' },
      { id: 2, code: 'A2', capacity: 4, status: 'OCCUPIED' },
      { id: 3, code: 'A3', capacity: 2, status: 'AVAILABLE' },
    ],
  },
]
const sessions = [{ id: 5, status: 'SERVING', tables: [{ id: 1, code: 'A1' }] }]
const busy = [
  { id: 5, status: 'SERVING', guestCount: 4, openedAt, tables: ['A1'], hasCharge: true },
  { id: 9, status: 'SERVING', guestCount: 2, openedAt, tables: ['A2'], hasCharge: false },
]

let host: HTMLDivElement
let root: Root

async function flush() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve()
  })
}

function button(label: string) {
  const btn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))
  if (!btn) throw new Error(`Button not found: ${label}`)
  return btn
}

function clickButton(label: string) {
  const btn = button(label)
  act(() => { btn.click() })
  return btn
}

function clickTable(code: string) {
  const tile = [...host.querySelectorAll<HTMLButtonElement>('.table-tile')].find((b) => b.textContent?.includes(code))
  if (!tile) throw new Error(`Table not found: ${code}`)
  act(() => { tile.click() })
}

function mockFloor(extra: (path: string, init?: RequestInit) => Promise<unknown> | undefined, held: unknown[] = []) {
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/floor-plan') return plan
    if (path === '/sessions/open') return sessions
    if (path === '/checkout/sessions') return busy
    if (path === '/ready-lines') return []
    if (path === '/overdue-lines') return []
    if (path === '/reservations/held-tables') return held
    const result = extra(path, init)
    if (result) return result
    throw new Error(`Unexpected API call: ${path}`)
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  apiMock.mockReset()
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

it('BR-B09, BR-D02, BR-E14: ô bàn hiện món chậm, bàn ghép, đã thanh toán; lọc Bàn của tôi', async () => {
  apiMock.mockImplementation(async (path: string) => ({
    '/floor-plan': [{ id: 1, name: 'Tầng 1', tables: ['A1', 'A2', 'A3', 'A4'].map((code, i) => ({ id: i + 1, code, capacity: 4, status: 'OCCUPIED' })) }],
    '/sessions/open': sessions,
    '/checkout/sessions': [
      { ...busy[0], tables: ['A1', 'A2'] },
      { ...busy[1], tables: ['A3'] },
    ],
    '/ready-lines': [],
    '/overdue-lines': [{ tableCodes: ['A3'] }],
    '/reservations/held-tables': [],
  } as Record<string, unknown>)[path])
  act(() => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />) })
  await flush()
  const tile = (code: string) => [...host.querySelectorAll('.table-tile')].find((t) => t.querySelector('.code')?.textContent === code)
  expect(tile('A1')?.textContent).toContain('Ghép A1, A2')
  expect(tile('A2')?.textContent).toContain('Ghép A1, A2')
  expect(tile('A3')?.textContent).toContain('Món chậm')
  expect(tile('A1')?.textContent).not.toContain('Món chậm')
  expect(tile('A4')?.textContent).toContain('Đã thanh toán')
  clickButton('Bàn của tôi')
  expect(tile('A1')).toBeDefined()
  expect(tile('A3')).toBeUndefined()
})

describe('FloorPlan UC-D02', () => {
  it('BR-A04, BR-A11: bàn cuối đang giữ không được chọn để mở phiên hoặc ghép', async () => {
    mockFloor(() => undefined, [{ tableId: 3, code: 'A3', arrivalTime: openedAt }])
    act(() => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />) })
    await flush()
    expect(button('A3').disabled).toBe(true)
    expect(host.textContent).toContain('Không còn bàn phù hợp')
    clickTable('A1')
    expect(button('Ghép bàn').disabled).toBe(true)
  })

  it('BR-E16: phiên không có gì phải trả thì đóng được ngay, phiên còn món tính tiền thì không', async () => {
    const calls: Array<{ path: string; body: unknown }> = []
    mockFloor(async (path, init) => {
      if (path !== '/sessions/9/close') return undefined
      calls.push({ path, body: JSON.parse(String(init?.body)) })
      return { sessionId: 9, tableIds: [2] }
    })

    act(() => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />) })
    await flush()
    clickTable('A1')
    expect(host.textContent).not.toContain('Khách đã rời')
    clickTable('A2')
    clickButton('Khách đã rời, không phải trả tiền')
    await flush()

    expect(calls).toEqual([{ path: '/sessions/9/close', body: { guestsLeft: true } }])
  })

  it('ghép bàn trống vào phiên đang mở kèm lý do', async () => {
    const calls: Array<{ path: string; body: Record<string, unknown> }> = []
    mockFloor(async (path, init) => {
      if (path !== '/sessions/5/attach-tables') return undefined
      calls.push({ path, body: JSON.parse(String(init?.body ?? '{}')) })
      return { sessionId: 5, tableIds: [3], tableCodes: ['A3'] }
    })

    act(() => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />) })
    await flush()
    clickTable('A1')
    clickButton('Ghép bàn')
    const checkbox = host.querySelector<HTMLInputElement>('.transfer input[type="checkbox"]')!
    act(() => { checkbox.click() })
    clickButton('Ghép bàn')
    await flush()

    expect(calls).toEqual([{ path: '/sessions/5/attach-tables', body: { tableIds: [3], reason: 'PARTY_GREW' } }])
  })

  it('gộp phiên khác sau khi xem tóm tắt và xác nhận hai nhóm khách đồng ý', async () => {
    const calls: Array<{ path: string; body: Record<string, unknown> }> = []
    mockFloor(async (path, init) => {
      if (path === '/sessions/9/merge-preview') return { sessionId: 9, status: 'SERVING', orderCount: 2, paidAmount: 150_000 }
      if (path === '/sessions/5/merge') {
        calls.push({ path, body: JSON.parse(String(init?.body ?? '{}')) })
        return { sessionId: 5, mergedSessionId: 9, status: 'SERVING', orderCount: 2, invoiceCount: 1, invoiceCodes: ['HD9N1'], paidAmount: 150_000, tableCodes: ['A1', 'A2'] }
      }
      return undefined
    })

    act(() => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />) })
    await flush()
    clickTable('A1')
    clickButton('Gộp với phiên khác')

    const select = host.querySelector<HTMLSelectElement>('.transfer select')!
    act(() => {
      select.value = '2'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush()
    expect(host.textContent).toContain('2 order')
    expect(host.textContent).toContain('150.000đ')

    const confirm = host.querySelector<HTMLInputElement>('.transfer input[type="checkbox"]')!
    expect(button('Gộp phiên').disabled).toBe(true)
    act(() => { confirm.click() })
    expect(button('Gộp phiên').disabled).toBe(false)
    clickButton('Gộp phiên')
    await flush()

    expect(calls).toEqual([{ path: '/sessions/5/merge', body: { mergeSessionId: 9, customersConfirmed: true } }])
  })

  it('không cho gộp khi chưa xem được tóm tắt phiên bị gộp', async () => {
    mockFloor(async (path) => {
      if (path === '/sessions/9/merge-preview') throw new Error('Mất kết nối')
      return undefined
    })

    act(() => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />) })
    await flush()
    clickTable('A1')
    clickButton('Gộp với phiên khác')
    const select = host.querySelector<HTMLSelectElement>('.transfer select')!
    act(() => {
      select.value = '2'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flush()
    act(() => { host.querySelector<HTMLInputElement>('.transfer input[type="checkbox"]')!.click() })

    expect(host.textContent).toContain('Mất kết nối')
    expect(button('Gộp phiên').disabled).toBe(true)
  })
})

it('lọc mã bàn không phân biệt hoa thường, giữ lựa chọn khi đổi bộ lọc', async () => {
  mockFloor(() => undefined)
  await act(async () => root.render(<FloorPlan onChange={() => {}} />))
  clickTable('A3')
  const query = host.querySelector<HTMLInputElement>('[aria-label="Tìm số bàn"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(query, 'a1')
    query.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.querySelectorAll('.table-tile')).toHaveLength(1)
  expect(host.querySelector('.table-tile')?.textContent).toContain('A1')
  expect(host.querySelector('.opener')?.textContent).toContain('A3')
  act(() => host.querySelector<HTMLInputElement>('.floor-title input')!.click())
  expect(host.querySelectorAll('.table-tile')).toHaveLength(0)
  clickButton('Xóa bộ lọc')
  expect(button('A3').getAttribute('aria-pressed')).toBe('true')
})

it('BR-A10: chạm bàn, chọn số khách một chạm rồi mở bàn; quá số chỗ thì nhắc (BR-A11)', async () => {
  const bodies: unknown[] = []
  mockFloor(async (path, init) => { if (path === '/sessions') { bodies.push(JSON.parse(String(init?.body))); return {} } })
  await act(async () => root.render(<FloorPlan onChange={() => {}} />))
  clickTable('A3')
  expect(button('Chọn số khách').disabled).toBe(true)
  const guests = (n: number) => act(() => host.querySelector<HTMLButtonElement>(`[aria-label="${n} khách"]`)!.click())
  guests(4)
  expect(host.textContent).toContain('Quá số chỗ')
  guests(2)
  expect(host.textContent).not.toContain('Quá số chỗ')
  clickButton('Mở bàn, 2 khách')
  await flush()
  expect(bodies).toEqual([{ guestCount: 2, tableIds: [3] }])
})

it('BR-A10: ô Khác gõ được số khách có hai chữ số', async () => {
  const bodies: unknown[] = []
  mockFloor(async (path, init) => { if (path === '/sessions') { bodies.push(JSON.parse(String(init?.body))); return {} } })
  await act(async () => root.render(<FloorPlan onChange={() => {}} />))
  clickTable('A3')
  const other = host.querySelector<HTMLInputElement>('[aria-label="Số khách khác"]')!
  // Gõ từng phím: phím sau nối vào số đang hiện trong ô.
  for (const key of ['1', '2']) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(other, other.value + key)
      other.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  expect(other.value).toBe('12')
  clickButton('Mở bàn, 12 khách')
  await flush()
  expect(bodies).toEqual([{ guestCount: 12, tableIds: [3] }])
})

it('đếm bàn theo trạng thái, món chờ mang không tính phần đã hủy', async () => {
  mockFloor(() => undefined)
  const base = apiMock.getMockImplementation()!
  apiMock.mockImplementation(async (path: string, init?: RequestInit) =>
    path === '/ready-lines' ? [{ tables: [{ code: 'A1' }], qtyReadyToServe: 3, qtyOrdered: 3, qtyCancelled: 1, qtyServed: 0 }]
      : path === '/checkout/sessions' ? [busy[0], { ...busy[1], status: 'AWAITING_PAYMENT' }] : base(path, init))
  await act(async () => root.render(<FloorPlan onChange={() => {}} />))
  await flush()
  const legend = host.querySelector('.legend')!.textContent
  for (const part of ['Trống 1', 'Có khách 1', 'Chờ thanh toán 1', 'Chờ dọn 0', '2phần chờ mang ra']) expect(legend).toContain(part)
  expect(host.querySelector('.table-tile [aria-label="2 phần chờ mang ra"]')).not.toBeNull()
})

it('lỗi mạng một nhịp giữ khung bàn đang mở, hai nhịp liền thì đóng để không mở nhầm phiên', async () => {
  vi.useFakeTimers()
  try {
    mockFloor(() => undefined)
    const base = apiMock.getMockImplementation()!
    let down = false
    apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (down && path === '/checkout/sessions') throw new TypeError('Failed to fetch')
      return base(path, init)
    })
    await act(async () => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />); await vi.advanceTimersByTimeAsync(0) })
    clickTable('A2')
    expect(host.querySelector('.opener')).not.toBeNull()
    down = true
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(host.querySelector('.opener')).not.toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(host.querySelector('.opener')).toBeNull()
  } finally {
    vi.useRealTimers()
  }
})

it('BR-D09: bàn vừa đổi khách ở máy khác thì không ghép nhầm vào phiên cũ', async () => {
  let current = busy
  const attach = vi.fn()
  mockFloor(async (path) => { if (path.endsWith('/attach-tables')) attach(); return undefined })
  const base = apiMock.getMockImplementation()!
  apiMock.mockImplementation(async (path: string, init?: RequestInit) =>
    path === '/checkout/sessions' ? current : path === '/sessions/open' ? [] : base(path, init))
  act(() => { root.render(<FloorPlan onChange={() => {}} onOpenSession={() => {}} />) })
  await flush()
  clickTable('A1')
  clickButton('Ghép bàn')
  act(() => { host.querySelector<HTMLInputElement>('.transfer input[type="checkbox"]')!.click() })
  current = [{ ...busy[0], tables: ['B1'] }, busy[1]]
  clickButton('Ghép bàn')
  await flush()
  expect(attach).not.toHaveBeenCalled()
  expect(host.textContent).toContain('Bàn A1 vừa đổi khách')
})

it('BR-F02: sơ đồ mở sẵn khu được giao, tìm số bàn thì tìm cả quán', async () => {
  const table = (id: number, code: string) => ({ id, code, capacity: 4, status: 'AVAILABLE' })
  apiMock.mockImplementation(async (path: string) => path === '/floor-plan'
    ? [{ id: 1, name: 'Tầng 1', tables: [table(1, '1')] }, { id: 2, name: 'Vỉa hè', tables: [table(2, '41')] }]
    : [])
  await act(async () => root.render(<FloorPlan onChange={() => {}} areaIds={[2]} />))
  const codes = () => [...host.querySelectorAll('.table-tile .code')].map((el) => el.textContent)
  expect(codes()).toEqual(['41'])
  clickButton('Tất cả')
  expect(codes()).toEqual(['1', '41'])
  clickButton('Khu của tôi')
  expect(codes()).toEqual(['41'])
  const query = host.querySelector<HTMLInputElement>('[aria-label="Tìm số bàn"]')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(query, '1')
    query.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(codes()).toEqual(['1', '41'])
})
