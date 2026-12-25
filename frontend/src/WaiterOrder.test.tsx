// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { WaiterOrder } from './WaiterOrder'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const { apiMock, createKeyMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  createKeyMock: vi.fn(),
}))

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>()
  return { ...actual, api: apiMock }
})

vi.mock('./realtime', () => ({
  createIdempotencyKey: createKeyMock,
  useRealtimeEvent: vi.fn(),
}))

const sessions = [
  { id: 1, status: 'SERVING', tables: [{ id: 1, code: 'A1', areaId: 1 }], qrToken: 'qr-1' },
  { id: 2, status: 'SERVING', tables: [{ id: 2, code: 'A2', areaId: 1 }], qrToken: 'qr-2' },
]

const menu = [
  {
    id: 10,
    name: 'Lạc rang',
    station: 'KITCHEN',
    active: true,
    soldOut: false,
    quickServe: false,
    taxGroupId: 1,
    saleUnits: [{ id: 100, name: 'Đĩa', price: 25000 }],
  },
]

function makeDraftOrder(orderId: number, qtyOrdered = 1) {
  return {
    id: orderId,
    createdById: 5,
    sentAt: null,
    requestKey: '',
    lines: [
      {
        id: orderId * 10,
        status: 'NOT_SENT',
        qtyOrdered,
        unitPrice: 25000,
        note: null,
        saleUnit: { id: 100, name: 'Đĩa', price: 25000, menuItem: { name: 'Lạc rang' } },
      },
    ],
  }
}

let host: HTMLDivElement
let root: Root
let keySeq = 0

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

function clickButton(label: string) {
  const btn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))
  if (!btn) throw new Error(`Button not found: ${label}`)
  act(() => { btn.click() })
}

function checkConfirm() {
  const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!
  if (!checkbox.checked) {
    act(() => { checkbox.click() })
  }
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  keySeq = 0
  apiMock.mockReset()
  createKeyMock.mockReset()
  createKeyMock.mockImplementation(() => `key-${++keySeq}`)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('WaiterOrder BR-B06 idempotency-key', () => {
  it('giữ cùng idempotency-key và gắn orderId khi thử lại lỗi mạng và 5xx trên cùng bản nháp', async () => {
    const submitCalls: Array<{ headers: Record<string, string>; body: Record<string, unknown> }> = []
    let submitAttempt = 0
    let session1Orders = [makeDraftOrder(101)]

    apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/sessions/open') return sessions
      if (path === '/menu') return menu
      if (path === '/sessions/1/orders') return { session: sessions[0], orders: session1Orders }
      if (path === '/sessions/1/orders/submit') {
        submitCalls.push({
          headers: (init?.headers ?? {}) as Record<string, string>,
          body: JSON.parse(String(init?.body ?? '{}')),
        })
        submitAttempt += 1
        if (submitAttempt === 1) throw new TypeError('Failed to fetch')
        if (submitAttempt === 2) throw new ApiError('Máy chủ tạm lỗi', 503)
        session1Orders = []
        return { order: { id: 101 }, reused: false }
      }
      throw new Error(`Unexpected API call: ${path}`)
    })

    act(() => { root.render(<WaiterOrder userId={5} initialSessionId={1} />) })
    await flush()

    checkConfirm()
    clickButton('Gửi bếp/quầy')
    await flush()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Bấm gửi lại')

    clickButton('Gửi bếp/quầy')
    await flush()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Bấm gửi lại')

    clickButton('Gửi bếp/quầy')
    await flush()
    expect(host.querySelector('[role="alert"]')).toBeNull()

    expect(submitCalls).toHaveLength(3)
    expect(submitCalls.map((c) => c.headers['idempotency-key'])).toEqual(['key-1', 'key-1', 'key-1'])
    expect(submitCalls.map((c) => c.body)).toEqual([
      { orderId: 101, confirmedReadBack: true },
      { orderId: 101, confirmedReadBack: true },
      { orderId: 101, confirmedReadBack: true },
    ])
  })

  it('không tái sử dụng khóa sau lỗi 4xx, khi đổi bản nháp hoặc đổi phiên', async () => {
    const submitCalls: Array<{ path: string; key: string; orderId: number }> = []
    let session1Orders = [makeDraftOrder(101, 1)]
    let session2Orders = [makeDraftOrder(202, 1)]
    let submitCount = 0

    apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/sessions/open') return sessions
      if (path === '/menu') return menu
      if (path === '/sessions/1/orders') return { session: sessions[0], orders: session1Orders }
      if (path === '/sessions/2/orders') return { session: sessions[1], orders: session2Orders }
      if (path === '/order-lines/1010' && init?.method === 'PATCH') {
        session1Orders = [makeDraftOrder(101, 2)]
        return {}
      }
      if (path.endsWith('/orders/submit')) {
        submitCount += 1
        const body = JSON.parse(String(init?.body ?? '{}')) as { orderId: number }
        const headers = (init?.headers ?? {}) as Record<string, string>
        submitCalls.push({ path, key: headers['idempotency-key'], orderId: body.orderId })
        if (submitCount === 1) throw new ApiError('Món vừa hết', 409)
        if (submitCount === 2) throw new ApiError('Lỗi tạm thời', 502)
        if (submitCount === 3) throw new ApiError('Lỗi tạm thời', 503)
        session2Orders = []
        return { order: { id: body.orderId }, reused: false }
      }
      throw new Error(`Unexpected API call: ${path}`)
    })

    act(() => { root.render(<WaiterOrder userId={5} initialSessionId={1} />) })
    await flush()

    // 1) Lỗi 409 -> không giữ khóa cũ ở lần gửi tiếp theo.
    checkConfirm()
    clickButton('Gửi bếp/quầy')
    await flush()

    // 2) Thử lại sau 409 -> khóa mới (key-2), gặp 502 -> giữ khóa.
    clickButton('Gửi bếp/quầy')
    await flush()

    // 3) Sửa bản nháp (thêm 1 phần Lạc rang) -> bỏ khóa cũ, lần gửi tiếp theo phải là key-3.
    clickButton('Lạc rang')
    await flush()
    expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false)
    checkConfirm()
    clickButton('Gửi bếp/quầy')
    await flush()

    // 4) Đổi sang bàn A2 (session 2, orderId 202) -> phải dùng khóa mới key-4.
    clickButton('A2')
    await flush()
    expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false)
    checkConfirm()
    clickButton('Gửi bếp/quầy')
    await flush()

    expect(submitCalls).toEqual([
      { path: '/sessions/1/orders/submit', key: 'key-1', orderId: 101 },
      { path: '/sessions/1/orders/submit', key: 'key-2', orderId: 101 },
      { path: '/sessions/1/orders/submit', key: 'key-3', orderId: 101 },
      { path: '/sessions/2/orders/submit', key: 'key-4', orderId: 202 },
    ])
  })

  it('tách lỗi tải lại sau khi gửi thành công và không tái sử dụng khóa cũ', async () => {
    let ordersLoadCount = 0
    const submitKeys: string[] = []

    apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/sessions/open') return sessions
      if (path === '/menu') return menu
      if (path === '/sessions/1/orders') {
        ordersLoadCount += 1
        if (ordersLoadCount === 1) return { session: sessions[0], orders: [makeDraftOrder(101)] }
        if (ordersLoadCount === 2) throw new TypeError('Refresh network failed')
        return { session: sessions[0], orders: [makeDraftOrder(102)] }
      }
      if (path === '/sessions/1/draft-lines' && init?.method === 'POST') return {}
      if (path === '/sessions/1/orders/submit') {
        submitKeys.push(((init?.headers ?? {}) as Record<string, string>)['idempotency-key'])
        return { order: { id: 101 }, reused: false }
      }
      throw new Error(`Unexpected API call: ${path}`)
    })

    act(() => { root.render(<WaiterOrder userId={5} initialSessionId={1} />) })
    await flush()

    checkConfirm()
    clickButton('Gửi bếp/quầy')
    await flush()

    // Gửi đã thành công: báo rõ lỗi tải lại, bỏ tích xác nhận và không còn dòng nháp cũ trong giỏ.
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Đã gửi bếp/quầy nhưng không tải lại được order')
    expect(host.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false)
    expect(host.textContent).toContain('Chưa chọn món')

    // Gọi món mới tạo bản nháp 102 -> gửi dùng khóa mới key-2.
    clickButton('Lạc rang')
    await flush()
    checkConfirm()
    clickButton('Gửi bếp/quầy')
    await flush()

    expect(submitKeys).toEqual(['key-1', 'key-2'])
  })
})

describe('WaiterOrder tìm món', () => {
  function type(text: string) {
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => {
      setter.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const tiles = () => [...host.querySelectorAll('.menu-tile .name')].map((n) => n.textContent)

  it('gõ không dấu vẫn ra món, tìm cả ngoài nhóm đang chọn', async () => {
    const bia = { ...menu[0], id: 11, name: 'Bia Hà Nội', station: 'BAR', saleUnits: [{ id: 110, name: 'Cốc', price: 15000 }] }
    const het = { ...menu[0], id: 12, name: 'Đậu rán', soldOut: true, saleUnits: [{ id: 120, name: 'Đĩa', price: 30000 }] }
    apiMock.mockImplementation(async (path: string) => {
      if (path === '/sessions/open') return sessions
      if (path === '/menu') return [...menu, bia, het]
      if (path === '/sessions/1/orders') return { session: sessions[0], orders: [] }
      throw new Error(`Unexpected API call: ${path}`)
    })
    act(() => { root.render(<WaiterOrder userId={5} initialSessionId={1} />) })
    await flush()

    clickButton('Món bếp')
    expect(tiles()).toEqual(['Lạc rang', 'Đậu rán'])
    type('ha noi')
    expect(tiles()).toEqual(['Bia Hà Nội'])
    type('dau')
    expect(tiles()).toEqual(['Đậu rán']) // món hết hiện mờ, không chạm được (BR-B03)
    expect(host.querySelector<HTMLButtonElement>('.menu-tile')!.disabled).toBe(true)
    expect(host.querySelector('.menu-tile')!.textContent).toContain('Hết món')
    type('khong co')
    expect(host.textContent).toContain('Không có món nào khớp')
    type('')
    expect(tiles()).toEqual(['Lạc rang', 'Đậu rán'])
  })
})

it('BR-B04: sửa giỏ mà mất phản hồi thì bỏ xác nhận cũ, lấy lại giỏ thật mới cho gửi', async () => {
  let online = true
  let saved = 2
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/sessions/open') return sessions
    if (path === '/menu') return menu
    if (init?.method === 'PATCH') { saved = 3; online = false }
    if (!online) throw new TypeError('Failed to fetch')
    return { orders: [makeDraftOrder(101, saved)] }
  })
  await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))
  const confirm = () => host.querySelector<HTMLInputElement>('.cart input[type="checkbox"]')!
  await act(async () => confirm().click())
  expect(confirm().checked).toBe(true)
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Thêm 1"]')!.click())
  expect([confirm().checked, confirm().disabled]).toEqual([false, true])
  online = true
  await act(async () => { clickButton('Tải lại giỏ món') })
  expect(host.textContent).toContain('3 phần')
  expect(confirm().disabled).toBe(false)
})

it('BR-B04: giỏ tải lúc mở bàn về muộn không ghi đè giỏ mới', async () => {
  let first!: (r: unknown) => void
  let asked = 0
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/sessions/open') return sessions
    if (path === '/menu') return menu
    if (init) return {}
    return asked++ === 0 ? new Promise((done) => { first = done }) : { orders: [makeDraftOrder(101, 3)] }
  })
  await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))
  await act(async () => { host.querySelector<HTMLButtonElement>('.menu-grid button, .menu button')!.click() })
  expect(host.textContent).toContain('3 phần')
  await act(async () => first({ orders: [makeDraftOrder(101, 2)] }))
  expect(host.textContent).toContain('3 phần')
})

it('BR-B04: thu gọn giỏ giữ nháp, muốn gửi phải mở lại và xác nhận', async () => {
  apiMock.mockImplementation(async (path: string) => {
    if (path === '/sessions/open') return sessions
    if (path === '/menu') return menu
    return { orders: [makeDraftOrder(101)] }
  })
  await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))
  clickButton('Thu gọn')
  expect(host.querySelector<HTMLElement>('.cart-lines')!.hidden).toBe(true)
  expect(host.textContent).not.toContain('Gửi bếp/quầy')
  expect(host.textContent).toContain('1 phần · 25.000đ')
  clickButton('Đọc lại, gửi')
  expect(host.querySelector('.cart-lines')?.textContent).toContain('Lạc rang')
  expect(host.querySelector<HTMLInputElement>('.cart input')?.checked).toBe(false)
})

it('gọi thêm món bàn đã gọi, chỉnh số lượng và ghi chú trong giỏ (BR-B04, BR-B05)', async () => {
  const calls: [string, string, unknown][] = []
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/sessions/open') return sessions
    if (path === '/menu') return menu
    if (init) { calls.push([String(init.method), path, init.body && JSON.parse(String(init.body))]); return {} }
    return { orders: [makeDraftOrder(101, 2), { ...makeDraftOrder(90), sentAt: '2026-12-24T03:00:00Z' }] }
  })
  await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))
  const press = (label: string) => act(async () => host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click())
  await act(async () => clickButton('+1 Lạc rang'))
  await press('Bớt 1')
  await press('Ghi chú cho Lạc rang')
  expect(host.textContent).not.toContain('Gửi bếp/quầy') // đang ghi chú dở thì chưa gửi được
  await typeNote('ít muối')
  await act(async () => host.querySelector<HTMLFormElement>('.cart-note')!.requestSubmit())
  expect(calls).toEqual([
    ['PATCH', '/order-lines/1010', { qtyOrdered: 3 }],
    ['PATCH', '/order-lines/1010', { qtyOrdered: 1 }],
    ['PATCH', '/order-lines/1010', { note: 'ít muối' }],
  ])
})

it('BR-B02, BR-B04: giỏ tính theo giá đã chốt, sửa ghi chú đúng từng dòng, bấm + không mất ghi chú đang gõ', async () => {
  const base = makeDraftOrder(101)
  const line = base.lines[0]
  const draft = { ...base, lines: [
    { ...line, unitPrice: 20000, note: 'ít muối' as string | null },
    { ...line, id: 1011, unitPrice: 25000, note: 'ít muối' as string | null },
  ] }
  const patched: string[] = []
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/sessions/open') return sessions
    if (path === '/menu') return menu
    if (init) { patched.push(`${path} ${String(init.body)}`); return {} }
    return { orders: [draft] }
  })
  await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))
  expect(host.textContent).toContain('2 phần · 45.000đ')
  expect(host.querySelectorAll('.cart-lines > li')).toHaveLength(2)
  const first = host.querySelector('.cart-lines > li')!
  const press = (label: string) => act(async () => first.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click())
  await press('Ghi chú cho Lạc rang')
  await typeNote('không muối')
  await press('Thêm 1')
  expect(host.querySelector<HTMLInputElement>('.cart-note input')?.value).toBe('không muối')
  await act(async () => host.querySelector<HTMLFormElement>('.cart-note')!.requestSubmit())
  expect(patched).toEqual(['/order-lines/1010 {"qtyOrdered":2}', '/order-lines/1010 {"note":"không muối"}'])
  expect(host.querySelector('.cart-note')).toBeNull()
  // Máy khác xóa dòng đang ghi chú: nút gửi phải hiện lại.
  await press('Ghi chú cho Lạc rang')
  expect(host.textContent).not.toContain('Gửi bếp/quầy')
  draft.lines = [draft.lines[1]]
  await act(async () => host.querySelectorAll<HTMLButtonElement>('.cart-lines [aria-label="Thêm 1"]')[1].click())
  expect(host.textContent).toContain('Gửi bếp/quầy')
})

/** Gõ vào ô ghi chú như người dùng, có sự kiện input. */
function typeNote(value: string) {
  const input = host.querySelector<HTMLInputElement>('.cart-note input')!
  return act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

it('BR-B04: mở ghi chú dòng khác không mất chữ đang gõ; lưu xong mà tải lại lỗi thì giỏ vẫn hiện ghi chú mới', async () => {
  const base = makeDraftOrder(101)
  const draft = { ...base, lines: [base.lines[0], { ...base.lines[0], id: 1011 }] }
  let down = false
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/sessions/open') return sessions
    if (path === '/menu') return menu
    if (init) return {}
    if (down) throw new TypeError('Failed to fetch')
    return { orders: [draft] }
  })
  await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))
  const note = (i: number) => act(async () => host.querySelectorAll<HTMLButtonElement>('[aria-label="Ghi chú cho Lạc rang"]')[i].click())
  await note(0)
  await typeNote('ít cay')
  await note(1)
  expect(host.querySelector<HTMLInputElement>('.cart-note input')!.value).toBe('')
  await note(0)
  expect(host.querySelector<HTMLInputElement>('.cart-note input')!.value).toBe('ít cay')
  down = true
  await act(async () => host.querySelector<HTMLFormElement>('.cart-note')!.requestSubmit())
  expect(host.querySelector('.cart-lines > li')!.textContent).toContain('· ít cay')
})

it('BR-B05: ghi chú gõ dở thì đóng ô là lưu, gửi thì bị giữ lại để lưu trước', async () => {
  const base = makeDraftOrder(101)
  const draft = { ...base, lines: [base.lines[0], { ...base.lines[0], id: 1011 }] }
  const patched: unknown[] = []
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/sessions/open') return sessions
    if (path === '/menu') return menu
    if (init?.method === 'PATCH') { patched.push([path, JSON.parse(String(init.body))]); return {} }
    if (init) throw new Error(`Không được gửi: ${path}`)
    return { orders: [draft] }
  })
  await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))
  const note = (i: number) => act(async () => host.querySelectorAll<HTMLButtonElement>('[aria-label="Ghi chú cho Lạc rang"]')[i].click())
  await note(0)
  await typeNote('ít cay')
  await note(0)
  expect(patched).toEqual([['/order-lines/1010', { note: 'ít cay' }]])
  // Gõ ở dòng thứ hai rồi chuyển sang ô dòng đầu: chữ chưa lưu, bấm gửi phải bị giữ lại.
  await note(1)
  await typeNote('không hành')
  await note(0)
  await note(0)
  await act(async () => host.querySelector<HTMLInputElement>('.cart input[type="checkbox"]')?.click())
  await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Gửi'))!.click())
  expect(host.textContent).toContain('chưa lưu')
  expect(host.querySelector<HTMLInputElement>('.cart-note input')!.value).toBe('không hành')
})

describe('WaiterOrder NV05 ghi chú một chạm', () => {
  const barItem = {
    id: 11,
    name: 'Bia hơi',
    station: 'BAR',
    active: true,
    soldOut: false,
    quickServe: true,
    taxGroupId: 1,
    saleUnits: [{ id: 110, name: 'Cốc', price: 15000 }],
  }

  function chipButton(label: string) {
    const btn = [...host.querySelectorAll<HTMLButtonElement>('.cart-note .chip')].find((b) => b.textContent === label)
    if (!btn) throw new Error(`Chip not found: ${label}`)
    return btn
  }

  it('thêm, bỏ, giữ chữ gõ tay, loại trừ cặp đối lập, thứ tự không phụ thuộc thứ tự chạm và gửi PATCH khi lưu', async () => {
    const patched: unknown[] = []
    const barDraft = {
      ...makeDraftOrder(101),
      lines: [
        makeDraftOrder(101).lines[0],
        {
          id: 1011,
          status: 'NOT_SENT',
          qtyOrdered: 2,
          unitPrice: 15000,
          note: null,
          saleUnit: { id: 110, name: 'Cốc', price: 15000, menuItem: { name: 'Bia hơi' } },
        },
      ],
    }
    apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/sessions/open') return sessions
      if (path === '/menu') return [...menu, barItem]
      if (init?.method === 'PATCH') { patched.push([path, JSON.parse(String(init.body))]); return {} }
      return { orders: [barDraft] }
    })

    await act(async () => root.render(<WaiterOrder userId={5} initialSessionId={1} />))

    // Mở ghi chú món bếp: gõ tự do rồi chạm ngược thứ tự cố định
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Ghi chú cho Lạc rang"]')!.click())
    const input = () => host.querySelector<HTMLInputElement>('.cart-note input')!
    await typeNote('thêm chanh')
    await act(async () => chipButton('không hành').click())
    await act(async () => chipButton('ít cay').click())
    expect(input().value).toBe('ít cay, không hành, thêm chanh')
    expect(chipButton('ít cay').getAttribute('aria-pressed')).toBe('true')

    // Chữ gõ tay giữ nguyên từng ký tự, kể cả khi có chữ trùng nhãn ở giữa câu
    await typeNote('chia 1,5 phần, ít cay, còn lại thường')
    await act(async () => chipButton('không hành').click())
    expect(input().value).toBe('không hành, chia 1,5 phần, ít cay, còn lại thường')
    await typeNote('ít cay, ít cay cho bé, ít cay')
    await act(async () => chipButton('không hành').click())
    expect(input().value).toBe('ít cay, không hành, ít cay cho bé, ít cay')
    await typeNote('ít cay, ít cay')
    await act(async () => chipButton('không hành').click())
    expect(input().value).toBe('ít cay, không hành, ít cay') // chữ gõ trùng nhãn không bị xóa
    await typeNote('ít cay, không hành, thêm chanh')

    // Cặp loại trừ: chạm "không cay" thay "ít cay"
    await act(async () => chipButton('không cay').click())
    expect(input().value).toBe('không cay, không hành, thêm chanh')
    expect(chipButton('ít cay').getAttribute('aria-pressed')).toBe('false')
    expect(chipButton('không cay').getAttribute('aria-pressed')).toBe('true')

    // Chạm lại để bỏ, vẫn giữ chữ gõ tay
    await act(async () => chipButton('không hành').click())
    expect(input().value).toBe('không cay, thêm chanh')

    // Lưu gửi PATCH đúng chuỗi ghi chú
    await act(async () => host.querySelector<HTMLFormElement>('.cart-note')!.requestSubmit())
    expect(patched).toEqual([['/order-lines/1010', { note: 'không cay, thêm chanh' }]])

    // Mở ghi chú món quầy bia: hiện chip đồ uống và loại trừ ít đá / không đá
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Ghi chú cho Bia hơi"]')!.click())
    await act(async () => chipButton('ra sau').click())
    await act(async () => chipButton('ít đá').click())
    expect(input().value).toBe('ít đá, ra sau')
    await act(async () => chipButton('không đá').click())
    expect(input().value).toBe('không đá, ra sau')

    // Quá 250 ký tự thì khóa chip sẽ làm tràn
    await typeNote('a'.repeat(246))
    expect(chipButton('ít đá').disabled).toBe(true)
  })
})
