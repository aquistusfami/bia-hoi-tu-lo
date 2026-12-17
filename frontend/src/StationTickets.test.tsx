// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  apiMock.mockReset()
  apiMock.mockImplementation(async () => [])
})

afterEach(() => {
  act(() => root.unmount())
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
    expect(host.querySelector('.ticket-line')?.textContent).toContain('Bia hơi')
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
    expect(host.querySelector('.ticket-line')?.textContent).toContain('Lạc rang')
  })

  it('chỉ tải lại phiếu với order.sent, line.status_changed, ticket.table_changed; tải cả hai khi reconnected hoặc đổi thực đơn', async () => {
    act(() => { root.render(<StationTickets station="KITCHEN" />) })
    await flush()

    expect(apiMock.mock.calls.map((c) => c[0])).toEqual([
      '/stations/KITCHEN/tickets',
      '/menu?includeInactive=true&station=KITCHEN',
    ])

    for (const ev of ['order.sent', 'line.status_changed', 'ticket.table_changed']) {
      apiMock.mockClear()
      act(() => { handlers.get(ev)?.() })
      await flush()
      expect(apiMock.mock.calls.map((c) => c[0])).toEqual(['/stations/KITCHEN/tickets'])
    }

    for (const ev of ['reconnected', 'menu.availability_changed']) {
      apiMock.mockClear()
      act(() => { handlers.get(ev)?.() })
      await flush()
      expect(apiMock.mock.calls.map((c) => c[0])).toEqual([
        '/stations/KITCHEN/tickets',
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
      lineId: 4, orderId: 8, status: 'IN_PROGRESS', tableCodes: ['A02'], menuItemName: 'Bia hơi',
      remainingToPrepare: remaining, effectiveQty: 4, qtyPrepared: 4 - remaining, waitingMinutes: 2,
    }]
    return []
  })
  await act(async () => root.render(<StationTickets station="BAR" />))
  const input = host.querySelector<HTMLInputElement>('.acts input')!
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '3')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const finish = () => host.querySelector<HTMLButtonElement>('.acts .ok')!.click()
  expect(host.textContent).toContain('Xong 3/4')
  await act(async () => finish())
  expect(remaining).toBe(1)
  expect(host.textContent).toContain('đã xong 3/4')
  await act(async () => finish())
  expect(remaining).toBe(0)
  expect(host.querySelector('.ticket-line')).toBeNull()
})
