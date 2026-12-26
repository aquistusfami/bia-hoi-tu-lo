// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useReadyAlert } from './ready-alert'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const { api, handlers, rooms } = vi.hoisted(() => ({ api: vi.fn(), handlers: new Map<string, (e?: unknown) => void>(), rooms: vi.fn() }))
vi.mock('./api', () => ({ api }))
vi.mock('./realtime', () => ({
  useRealtimeEvent: (event: string, handler: () => void) => { handlers.set(event, handler) },
  useRealtimeRooms: rooms,
}))

function Probe({ on }: { on: boolean }) {
  const { waiting, fresh, undone, dismissUndone } = useReadyAlert(on, [3])
  return (
    <div>
      <p>{waiting}|{fresh.map((l) => l.menuItemName).join()}<i>{fresh.flatMap((l) => l.tableCodes).join()}</i></p>
      <span data-undone>{undone.map((l) => `Bàn ${l.tableCodes.join(', ')}: ${l.menuItemName}${l.qtyLeft ? ` còn ${l.qtyLeft}` : ''}`).join(';')}</span>
      <button type="button" onClick={dismissUndone}>Tắt</button>
    </div>
  )
}
const ready = { lineId: 8, menuItemName: 'Nem', saleUnitName: 'đĩa', tableCodes: ['B02'] }

it('BR-B09: món xong thì hiện tên món, số phần chờ mang; mang hết thì tự tắt', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  api.mockResolvedValue([])
  await act(async () => root.render(<Probe on />))
  expect(host.querySelector('p')!.textContent).toBe('0|')
  expect(rooms).toHaveBeenLastCalledWith(['area:3'])
  // Bếp xong 3, đã hủy 1 trong 4: chỉ còn 3 phần phải mang (BR-C01).
  api.mockResolvedValue([{ id: 8, tables: [{ code: 'B05' }], qtyReadyToServe: 4, qtyOrdered: 4, qtyCancelled: 1, qtyServed: 0 }])
  await act(async () => handlers.get('line.ready')!(ready))
  expect(host.querySelector('p')!.textContent).toBe('3|NemB05') // BR-D02: khách đã chuyển từ B02 sang B05
  api.mockResolvedValue([{ id: 8, tables: [{ code: 'B07' }], qtyReadyToServe: 4, qtyOrdered: 4, qtyCancelled: 1, qtyServed: 0 }])
  await act(async () => handlers.get('session.table_changed')!({ sessionId: 1, toTableCodes: ['B07'] }))
  expect(host.querySelector('p')!.textContent).toBe('3|NemB07')
  api.mockResolvedValue([])
  await act(async () => handlers.get('line.served')!())
  expect(host.querySelector('p')!.textContent).toBe('0|')
  act(() => root.unmount())
})

it('BR-B09: người khác đã mang món đó thì thôi báo; phản hồi cũ về muộn không xóa thông báo mới', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  let late!: (rows: unknown[]) => void
  const line = (id: number) => ({ id, tables: [], qtyReadyToServe: 1, qtyOrdered: 1, qtyCancelled: 0, qtyServed: 0 })
  api.mockReturnValueOnce(new Promise((resolve) => { late = resolve }))
  await act(async () => root.render(<Probe on />))
  api.mockResolvedValue([line(8), line(9)])
  await act(async () => handlers.get('line.ready')!(ready))
  await act(async () => handlers.get('line.ready')!({ ...ready, lineId: 9, menuItemName: 'Lạc' }))
  await act(async () => late([]))
  expect(host.querySelector('p')!.textContent).toBe('2|Nem,Lạc')
  api.mockResolvedValue([line(8)])
  await act(async () => handlers.get('line.served')!())
  expect(host.querySelector('p')!.textContent).toBe('1|Nem')
  act(() => root.unmount())
})

it('vai trò không mang món: không tải, không báo', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  api.mockClear()
  await act(async () => root.render(<Probe on={false} />))
  await act(async () => handlers.get('line.ready')!(ready))
  expect(api).not.toHaveBeenCalled()
  expect(host.querySelector('p')!.textContent).toBe('0|')
  act(() => root.unmount())
})

it('NV21 BR-B08: line.ready_undone tải lại số chờ mang, hiện thông báo không reo chuông, tự tắt khi line.ready về lại', async () => {
  let beeps = 0
  class FakeAudioContext {
    state = 'running'
    currentTime = 0
    destination = {}
    createOscillator() { return { frequency: {}, connect: () => ({ connect: () => {} }), start: () => { beeps += 1 }, stop: () => {} } }
    createGain() { return { gain: {} } }
  }
  vi.stubGlobal('AudioContext', FakeAudioContext)
  const host = document.createElement('div')
  const root = createRoot(host)
  try {
    api.mockResolvedValue([{ id: 8, tables: [{ code: '3' }], qtyReadyToServe: 1, qtyOrdered: 1, qtyCancelled: 0, qtyServed: 0 }])
    await act(async () => root.render(<Probe on />))
    expect(host.querySelector('p')!.textContent).toBe('1|')

    api.mockResolvedValue([])
    await act(async () => handlers.get('line.ready_undone')!({ lineId: 8, menuItemName: 'Cơm rang thập cẩm', saleUnitName: 'đĩa', tableCodes: ['3'] }))
    expect(host.querySelector('p')!.textContent).toBe('0|')
    expect(host.querySelector('[data-undone]')!.textContent).toBe('Bàn 3: Cơm rang thập cẩm')
    expect(beeps).toBe(0)

    // Báo xong lại cho đúng dòng đó thì xóa thông báo chưa xong
    api.mockResolvedValue([{ id: 8, tables: [{ code: '3' }], qtyReadyToServe: 1, qtyOrdered: 1, qtyCancelled: 0, qtyServed: 0 }])
    await act(async () => handlers.get('line.ready')!({ lineId: 8, menuItemName: 'Cơm rang thập cẩm', saleUnitName: 'đĩa', tableCodes: ['3'] }))
    expect(host.querySelector('[data-undone]')!.textContent).toBe('')
    expect(beeps).toBe(1)

    // Món khác vừa xong thì tin cũ không được che
    await act(async () => handlers.get('line.ready_undone')!({ lineId: 8, menuItemName: 'Cơm rang thập cẩm', saleUnitName: 'đĩa', tableCodes: ['3'], qtyLeft: 0 }))
    await act(async () => handlers.get('line.ready')!({ lineId: 9, menuItemName: 'Nem', saleUnitName: 'đĩa', tableCodes: ['5'] }))
    expect(host.querySelector('[data-undone]')!.textContent).toBe('')

    // Đóng thủ công bằng dismissUndone
    api.mockResolvedValue([])
    await act(async () => handlers.get('line.ready_undone')!({ lineId: 8, menuItemName: 'Cơm rang thập cẩm', saleUnitName: 'đĩa', tableCodes: ['3'] }))
    expect(host.querySelector('[data-undone]')!.textContent).toBe('Bàn 3: Cơm rang thập cẩm')
    await act(async () => host.querySelector('button')!.click())
    expect(host.querySelector('[data-undone]')!.textContent).toBe('')
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
})

it('BR-B08, BR-D02: thông báo chưa xong đổi theo bàn mới và số còn mang được', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const undone = () => host.querySelector('[data-undone]')!.textContent
  const line = (code: string, qtyServed: number) => [{ id: 8, tables: [{ code }], qtyReadyToServe: 2 - qtyServed, qtyOrdered: 3, qtyCancelled: 0, qtyServed }]
  api.mockResolvedValue(line('3', 0))
  await act(async () => root.render(<Probe on />))
  await act(async () => handlers.get('line.ready_undone')!({ ...ready, sessionId: 1, tableCodes: ['3'], qtyLeft: 2 }))
  expect(undone()).toBe('Bàn 3: Nem còn 2')
  api.mockResolvedValue(line('8', 1))
  await act(async () => handlers.get('session.table_changed')!({ sessionId: 1, toTableCodes: ['8'] }))
  expect(undone()).toBe('Bàn 8: Nem còn 1')
  api.mockResolvedValue([]) // phần đã xong được mang hết, phần lùi vẫn đang làm
  await act(async () => handlers.get('line.served')!())
  expect(undone()).toBe('Bàn 8: Nem')
  await act(async () => handlers.get('session.table_changed')!({ sessionId: 1, toTableCodes: ['9'] }))
  expect(undone()).toBe('Bàn 9: Nem')
  // Phiên bị gộp: món theo phiên nhận, lần đổi bàn sau vẫn cập nhật
  await act(async () => handlers.get('session.table_changed')!({ sessionId: 2, mergedSessionId: 1, toTableCodes: ['9', '10'] }))
  expect(undone()).toBe('Bàn 9, 10: Nem')
  await act(async () => handlers.get('session.table_changed')!({ sessionId: 2, toTableCodes: ['10', '12'] }))
  expect(undone()).toBe('Bàn 10, 12: Nem')
  act(() => root.unmount())
})
