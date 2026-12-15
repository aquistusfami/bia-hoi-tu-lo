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
