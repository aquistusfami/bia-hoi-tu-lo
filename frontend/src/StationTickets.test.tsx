// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signal } from './ready-alert'
import { StationTickets } from './StationTickets'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const { apiMock, handlers } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  handlers: new Map<string, () => void>(),
}))

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>()
  return { ...actual, api: apiMock }
})

vi.mock('./realtime', () => ({
  useRealtimeEvent: (event: string, handler: () => void) => {
    handlers.set(event, handler)
  },
}))

let host: HTMLDivElement
let root: Root
let tick = 1000 // mỗi lần hỏi giờ trôi 1 giây: nút không còn bị khóa nửa giây sau khi mẻ đổi

async function flush() {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  handlers.clear()
  tick = 1000
  let now = 1_800_000_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => (now += tick))
  apiMock.mockReset()
  apiMock.mockImplementation(async () => [])
})

afterEach(() => {
  act(() => root.unmount())
  vi.restoreAllMocks()
  host.remove()
})

describe('StationTickets realtime reload', () => {
  it('NFR01: hiển thị phiếu đã nhận trong lúc lần tải tiếp theo còn chờ', async () => {
    let resolveFirst!: (value: unknown[]) => void
    apiMock.mockReturnValueOnce(new Promise<unknown[]>((resolve) => { resolveFirst = resolve }))
    act(() => { root.render(<StationTickets station="BAR" />) })
    apiMock.mockReturnValueOnce(new Promise(() => {}))
    act(() => { handlers.get('order.sent')?.() })
    await act(async () => {
      resolveFirst([{ lineId: 2, orderId: 2, tableCodes: ['A02'], menuItemName: 'Bia hơi', status: 'SENT' }])
    })
    expect(host.querySelector('.ticket')?.textContent).toContain('Bia hơi')
  })

  it('BR-B08: phản hồi tải ban đầu đến muộn không làm mất phiếu vừa nhận', async () => {
    let resolveInitial!: (value: unknown[]) => void
    const initial = new Promise<unknown[]>((resolve) => { resolveInitial = resolve })
    apiMock.mockReturnValueOnce(initial)
    act(() => { root.render(<StationTickets station="KITCHEN" />) })
    apiMock.mockResolvedValueOnce([{
      lineId: 1, orderId: 1, tableCodes: ['A01'], status: 'SENT',
      menuItemName: 'Lạc rang', remainingToPrepare: 1, waitingMinutes: 0,
    }])
    act(() => { handlers.get('order.sent')?.() })
    await flush()
    await act(async () => { resolveInitial([]) })
    expect(host.querySelector('.ticket')?.textContent).toContain('Lạc rang')
  })

  it('thực đơn tải lỗi thì phiếu tải xong không xóa mất báo lỗi', async () => {
    apiMock.mockImplementation((path: string) => path.startsWith('/menu') ? Promise.reject(new Error('Lỗi máy chủ')) : Promise.resolve([]))
    act(() => { root.render(<StationTickets station="KITCHEN" />) })
    await flush()
    act(() => { handlers.get('order.sent')?.() })
    await flush()
    expect(host.querySelector('[role=alert]')?.textContent).toContain('Lỗi máy chủ')
  })

  it('chỉ tải lại phiếu và món vừa xong với order.sent, line.status_changed, ticket.table_changed, cancel.updated (BR-C04); tải cả thực đơn khi reconnected hoặc đổi thực đơn', async () => {
    act(() => { root.render(<StationTickets station="KITCHEN" />) })
    await flush()

    expect(apiMock.mock.calls.map((c) => c[0])).toEqual([
      '/stations/KITCHEN/tickets',
      '/stations/KITCHEN/ready-lines',
      '/menu?includeInactive=true&station=KITCHEN',
    ])

    for (const ev of ['order.sent', 'line.status_changed', 'ticket.table_changed', 'cancel.updated']) {
      apiMock.mockClear()
      act(() => { handlers.get(ev)?.() })
      await flush()
      expect(apiMock.mock.calls.map((c) => c[0])).toEqual([
        '/stations/KITCHEN/tickets',
        '/stations/KITCHEN/ready-lines',
      ])
    }


    for (const ev of ['reconnected', 'menu.availability_changed']) {
      apiMock.mockClear()
      act(() => { handlers.get(ev)?.() })
      await flush()
      expect(apiMock.mock.calls.map((c) => c[0])).toEqual([
        '/stations/KITCHEN/tickets',
        '/stations/KITCHEN/ready-lines',
        '/menu?includeInactive=true&station=KITCHEN',
      ])
    }
  })
})

it('BR-B08: báo xong từng phần rồi chỉ gửi số còn lại', async () => {
  let remaining = 4
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      remaining -= JSON.parse(String(init.body)).qty
      return {}
    }
    if (path.endsWith('/tickets') && remaining) return [{
      lineId: 4, orderId: 8, status: remaining === 4 ? 'SENT' : 'IN_PROGRESS', tableCodes: ['A02'], menuItemName: 'Bia hơi',
      remainingToPrepare: remaining, effectiveQty: 4, qtyPrepared: 4 - remaining, waitingMinutes: 2,
    }]
    return []
  })
  await act(async () => root.render(<StationTickets station="BAR" />))
  await act(async () => host.querySelector<HTMLButtonElement>('.acts [aria-label="Bớt 1"]')!.click())
  const finish = () => host.querySelector<HTMLButtonElement>('.acts .ok')!.click()
  expect(host.textContent).toContain('Xong 3/4')
  tick = 0
  await act(async () => finish())
  expect(remaining).toBe(1)
  expect(host.textContent).toContain('đã xong 3/4')
  await act(async () => finish()) // chạm đúp: số trên nút vừa đổi nên bỏ qua
  expect(remaining).toBe(1)
  tick = 1000
  await act(async () => finish())
  expect(remaining).toBe(0)
  expect(host.querySelector('.ticket-line')).toBeNull()
})

const nem = { lineId: 1, orderId: 1, status: 'SENT', tableCodes: ['A01'], menuItemName: 'Nem', saleUnitName: 'đĩa', remainingToPrepare: 2, effectiveQty: 2, qtyPrepared: 0, waitingMinutes: 1, note: null }

it('BR-B08: bếp chạm "Xong ngay" hai lần mới báo xong để tránh báo nhầm', async () => {
  const sent: unknown[] = []
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') { sent.push(JSON.parse(String(init.body))); return {} }
    return path.endsWith('/tickets') ? [nem] : []
  })
  await act(async () => root.render(<StationTickets station="KITCHEN" />))
  const finish = () => host.querySelector<HTMLButtonElement>('.acts button:not([type="button"])')!
  await act(async () => finish().click())
  expect(sent).toEqual([])
  expect(finish().textContent).toContain('Chạm lại')
  await act(async () => finish().click())
  expect(sent).toEqual([{ action: 'READY', qty: 2 }])
})

it('BR-B08: mẻ đổi sang bàn khác thì phải chạm "Xong ngay" lại từ đầu', async () => {
  let line = nem
  apiMock.mockImplementation(async (path: string) => (path.endsWith('/tickets') ? [line] : []))
  await act(async () => root.render(<StationTickets station="KITCHEN" />))
  const finish = () => host.querySelector<HTMLButtonElement>('.acts button:not([type="button"])')!
  await act(async () => finish().click())
  expect(finish().textContent).toContain('Chạm lại')
  line = { ...nem, lineId: 9, orderId: 9, tableCodes: ['A09'] }
  await act(async () => handlers.get('order.sent')?.())
  expect(finish().textContent).toBe('Xong ngay 2')
  line = nem // quay về mẻ cũ: xác nhận cũ không được sống lại
  await act(async () => handlers.get('order.sent')?.())
  expect(finish().textContent).toBe('Xong ngay 2')
})

it('gộp theo món: phần chưa làm, đang làm và phần có ghi chú tách mẻ riêng', async () => {
  apiMock.mockImplementation(async (path: string) => path.endsWith('/tickets')
    ? [nem, { ...nem, lineId: 2, orderId: 2, remainingToPrepare: 1, note: 'ít cay' }, { ...nem, lineId: 3, orderId: 3, status: 'IN_PROGRESS', remainingToPrepare: 4 }]
    : [])
  await act(async () => root.render(<StationTickets station="KITCHEN" />))
  expect(host.querySelectorAll('.ticket')).toHaveLength(1)
  expect(host.querySelector('.ticket .total')?.textContent).toBe('3')
  expect([...host.querySelectorAll('.ticket-line .state')].map((el) => el.textContent)).toEqual(['Chưa làm 2', 'Chưa làm 1', 'Đang làm 4'])
})

it('BR-B08: báo xong một mẻ thì bàn gửi trước nhận trước; lỗi giữa chừng vẫn hiện sau khi tải lại', async () => {
  const sent: unknown[] = []
  const cooking = { ...nem, status: 'IN_PROGRESS' }
  apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      if (path.includes('/3/')) throw new Error('Món đã hủy')
      sent.push([path, JSON.parse(String(init.body))])
      return {}
    }
    return path.endsWith('/tickets') ? [cooking, { ...cooking, lineId: 2, orderId: 2, tableCodes: ['A02'] }, { ...cooking, lineId: 3, orderId: 3, tableCodes: ['A03'] }] : []
  })
  await act(async () => root.render(<StationTickets station="KITCHEN" />))
  const finish = () => host.querySelector<HTMLButtonElement>('.acts .ok')!.click()
  for (let i = 0; i < 3; i++) await act(async () => host.querySelector<HTMLButtonElement>('.acts [aria-label="Bớt 1"]')!.click())
  await act(async () => finish())
  const first = ['/order-lines/1/status', { action: 'READY', qty: 2 }]
  expect(sent).toEqual([first, ['/order-lines/2/status', { action: 'READY', qty: 1 }]])
  await act(async () => finish())
  expect(sent.slice(2)).toEqual([first, ['/order-lines/2/status', { action: 'READY', qty: 2 }]])
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('Món đã hủy')
})

it('BR-B09: số phút chờ tự tải lại; chưa tải được thì không báo hết phiếu', async () => {
  vi.useFakeTimers()
  try {
    apiMock.mockRejectedValueOnce(new Error('Không kết nối được máy chủ'))
    await act(async () => root.render(<StationTickets station="KITCHEN" />))
    expect(host.textContent).not.toContain('Không có phiếu')
    apiMock.mockImplementation(async (path: string) => (path.endsWith('/tickets') ? [{ ...nem, waitingMinutes: 16 }] : []))
    await act(async () => vi.advanceTimersByTimeAsync(30_000))
    expect(host.textContent).toContain('16 phút')
  } finally {
    vi.useRealTimers()
  }
})

describe('StationTickets NV21 BR-B08 chuông báo món mới', () => {
  // ready-alert giữ một AudioContext cho cả trang nên hai test dùng chung trạng thái này.
  const audio = { state: 'running', beeps: 0, allow: () => {} }
  class FakeAudioContext extends EventTarget {
    currentTime = 0
    destination = {}
    get state() { return audio.state }
    resume() {
      return new Promise<void>((done) => {
        const earlier = audio.allow
        audio.allow = () => { audio.state = 'running'; this.dispatchEvent(new Event('statechange')); earlier(); done() }
      })
    }
    createOscillator() {
      return { frequency: {}, connect: () => ({ connect: () => {} }), start: () => { audio.beeps += 1 }, stop: () => {} }
    }
    createGain() { return { gain: {} } }
  }
  beforeEach(() => {
    audio.beeps = 0
    vi.stubGlobal('AudioContext', FakeAudioContext)
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('lần tải đầu im lặng; có dòng SENT mới reo 1 lần; tải lại danh sách cũ im lặng; 2 dòng mới cùng lúc reo 1 lần', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000)
    audio.state = 'running'
    let list = [nem]
    apiMock.mockImplementation(async (path: string) => (path.endsWith('/tickets') ? list : []))

    await act(async () => root.render(<StationTickets station="KITCHEN" />))
    expect(audio.beeps).toBe(0)

    list = [nem, { ...nem, lineId: 2, orderId: 2 }]
    await act(async () => handlers.get('order.sent')?.())
    expect(audio.beeps).toBe(1)

    // Cùng danh sách tải lại: không reo
    await act(async () => handlers.get('line.status_changed')?.())
    expect(audio.beeps).toBe(1)

    // Hai dòng SENT mới trong một lần tải: chỉ reo 1 lần
    list = [...list, { ...nem, lineId: 3, orderId: 3 }, { ...nem, lineId: 4, orderId: 4 }]
    signal() // màn Kết thúc ca báo cùng lúc: không kêu thêm
    expect(audio.beeps).toBe(1)
    clock.mockReturnValue(12_000)
    await act(async () => handlers.get('order.sent')?.())
    expect(audio.beeps).toBe(2)
    clock.mockRestore()
  })

  it('trình duyệt chặn tiếng: hiện nút "Bật chuông"; mở khóa thì kêu một tiếng dù đã có nhiều món mới, rồi ẩn nút', async () => {
    audio.state = 'suspended'
    let list = [nem]
    apiMock.mockImplementation(async (path: string) => (path.endsWith('/tickets') ? list : []))
    await act(async () => root.render(<StationTickets station="KITCHEN" />))
    expect(host.querySelector('.station-title button')).toBeNull()
    await act(async () => { await new Promise((done) => setTimeout(done, 550)) })
    const button = host.querySelector<HTMLButtonElement>('.station-title button')!
    expect(button.textContent).toBe('Bật chuông')

    for (const lineId of [2, 3]) {
      list = [...list, { ...nem, lineId, orderId: lineId }]
      await act(async () => handlers.get('order.sent')?.())
    }
    expect(audio.beeps).toBe(0)
    await act(async () => { button.click(); audio.allow() })
    expect(audio.beeps).toBe(1)
    expect(host.querySelector('.station-title button')).toBeNull()
  })

  it('món quay lại từ Chưa xong (IN_PROGRESS, đã thấy) không reo chuông', async () => {
    audio.state = 'running'
    let tickets: unknown[] = [nem]
    apiMock.mockImplementation(async (path: string) => (path.endsWith('/tickets') ? tickets : []))
    await act(async () => root.render(<StationTickets station="KITCHEN" />))
    expect(audio.beeps).toBe(0)

    tickets = []
    await act(async () => handlers.get('line.status_changed')?.())
    tickets = [{ ...nem, status: 'IN_PROGRESS', remainingToPrepare: 1, qtyPrepared: 1 }]
    await act(async () => handlers.get('line.status_changed')?.())
    expect(audio.beeps).toBe(0)
  })
})

describe('StationTickets NV21 BR-B08 Chưa xong (vừa báo xong)', () => {
  const readyLine = {
    lineId: 10,
    tableCodes: ['A03'],
    menuItemName: 'Cơm rang thập cẩm',
    saleUnitName: 'đĩa',
    note: 'không hành',
    undoableQty: 2,
    qtyPrepared: 2,
    readyAt: '2026-12-25T11:00:00Z',
  }

  it('ẩn khi rỗng; hiện đủ thông tin, chọn số ít hơn và gửi UNDO_READY một chạm, tải lại cả khi lỗi', async () => {
    const sent: unknown[] = []
    let ready: unknown[] = []
    let failUndo = false
    apiMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        if (failUndo) throw new Error('Phục vụ đã mang ra rồi')
        sent.push([path, JSON.parse(String(init.body))])
        ready = []
        return {}
      }
      if (path.endsWith('/ready-lines')) return ready
      return []
    })

    await act(async () => root.render(<StationTickets station="KITCHEN" />))
    expect(host.textContent).not.toContain('Vừa báo xong')

    ready = [readyLine]
    await act(async () => handlers.get('line.status_changed')?.())
    expect(host.textContent).toContain('Vừa báo xong · 1 món chưa mang ra')
    expect(host.textContent).toContain('Cơm rang thập cẩm')
    expect(host.textContent).toContain('Bàn A03')
    expect(host.textContent).toContain('Ghi chú: không hành')
    expect(host.textContent).toContain('Chưa xong 2')

    // Chọn bớt 1 phần rồi bấm Chưa xong một chạm
    await act(async () => host.querySelector<HTMLButtonElement>('details:not(.stock) [aria-label="Bớt 1"]')!.click())
    const undoBtn = () => host.querySelector<HTMLButtonElement>('details:not(.stock) .acts > button.secondary')!
    expect(undoBtn().textContent).toBe('Chưa xong')
    await act(async () => undoBtn().click())
    expect(sent).toEqual([['/order-lines/10/status', { action: 'UNDO_READY', qty: 1, qtyPrepared: 2 }]])
    expect(host.textContent).not.toContain('Vừa báo xong')

    // Lỗi khi gửi UNDO_READY vẫn hiện actionError và tải lại danh sách
    ready = [{ ...readyLine, undoableQty: 1 }]
    await act(async () => handlers.get('line.status_changed')?.())
    failUndo = true
    apiMock.mockClear()
    await act(async () => undoBtn().click())
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Phục vụ đã mang ra rồi')
    expect(apiMock.mock.calls.some(([p]) => p === '/stations/KITCHEN/tickets')).toBe(true)
    expect(apiMock.mock.calls.some(([p]) => p === '/stations/KITCHEN/ready-lines')).toBe(true)
  })

  it('lỗi tải danh sách vừa báo xong không che danh sách phiếu; phản hồi cũ không ghi đè phản hồi mới', async () => {
    let resolveOld!: (v: unknown[]) => void
    let call = 0
    apiMock.mockImplementation((path: string) => {
      if (path.endsWith('/tickets')) return Promise.resolve([nem])
      if (path.endsWith('/ready-lines')) {
        call += 1
        if (call === 1) return Promise.reject(new Error('Lỗi tạm'))
        if (call === 2) return new Promise<unknown[]>((r) => { resolveOld = r })
        return Promise.resolve([readyLine])
      }
      return Promise.resolve([])
    })

    await act(async () => root.render(<StationTickets station="KITCHEN" />))
    expect(host.querySelector('.ticket')?.textContent).toContain('Nem')
    expect(host.textContent).not.toContain('Vừa báo xong')

    act(() => { handlers.get('line.status_changed')?.() }) // call 2 (chậm)
    await act(async () => handlers.get('line.status_changed')?.()) // call 3 (mới hơn, trả về readyLine)
    expect(host.textContent).toContain('Vừa báo xong · 1 món chưa mang ra')
    await act(async () => { resolveOld([]) }) // call 2 về muộn không được xóa readyLine
    expect(host.textContent).toContain('Vừa báo xong · 1 món chưa mang ra')
  })
})
