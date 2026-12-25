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
  const { waiting, fresh } = useReadyAlert(on, [3])
  return <p>{waiting}|{fresh.map((l) => l.menuItemName).join()}<i>{fresh.flatMap((l) => l.tableCodes).join()}</i></p>
}
const ready = { lineId: 8, menuItemName: 'Nem', saleUnitName: 'đĩa', tableCodes: ['B02'] }

it('BR-B09: món xong thì hiện tên món, số phần chờ mang; mang hết thì tự tắt', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  api.mockResolvedValue([])
  await act(async () => root.render(<Probe on />))
  expect(host.textContent).toBe('0|')
  expect(rooms).toHaveBeenLastCalledWith(['area:3'])
  // Bếp xong 3, đã hủy 1 trong 4: chỉ còn 3 phần phải mang (BR-C01).
  api.mockResolvedValue([{ id: 8, tables: [{ code: 'B05' }], qtyReadyToServe: 4, qtyOrdered: 4, qtyCancelled: 1, qtyServed: 0 }])
  await act(async () => handlers.get('line.ready')!(ready))
  expect(host.textContent).toBe('3|NemB05') // BR-D02: khách đã chuyển từ B02 sang B05
  api.mockResolvedValue([{ id: 8, tables: [{ code: 'B07' }], qtyReadyToServe: 4, qtyOrdered: 4, qtyCancelled: 1, qtyServed: 0 }])
  await act(async () => handlers.get('session.table_changed')!())
  expect(host.textContent).toBe('3|NemB07')
  api.mockResolvedValue([])
  await act(async () => handlers.get('line.served')!())
  expect(host.textContent).toBe('0|')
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
  expect(host.textContent).toBe('2|Nem,Lạc')
  api.mockResolvedValue([line(8)])
  await act(async () => handlers.get('line.served')!())
  expect(host.textContent).toBe('1|Nem')
  act(() => root.unmount())
})

it('vai trò không mang món: không tải, không báo', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  api.mockClear()
  await act(async () => root.render(<Probe on={false} />))
  await act(async () => handlers.get('line.ready')!(ready))
  expect(api).not.toHaveBeenCalled()
  expect(host.textContent).toBe('0|')
  act(() => root.unmount())
})
