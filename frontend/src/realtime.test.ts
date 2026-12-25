// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { realtimeClient } from './realtime'

class FakeSocket {
  static last: FakeSocket
  onopen?: () => void
  onclose?: () => void
  onmessage?: (e: { data: string }) => void
  constructor() { FakeSocket.last = this }
  close() {}
}

afterEach(() => {
  realtimeClient.disconnect()
  vi.unstubAllGlobals()
})

it('lần nối đầu cũng báo các màn tải lại, để không sót phiếu gửi trước khi nối xong', async () => {
  vi.stubGlobal('WebSocket', FakeSocket)
  const reload = vi.fn()
  const off = realtimeClient.on('reconnected', reload)
  realtimeClient.connectGuest('ma-qr')
  await Promise.resolve()
  expect(reload).not.toHaveBeenCalled()
  FakeSocket.last.onopen!()
  expect(reload).toHaveBeenCalledTimes(1)
  off()
})

it('hai màn cùng nghe một phòng: rời một màn vẫn còn nhận, rời cả hai mới bỏ phòng', async () => {
  const sent: { type: string; rooms: string[] }[] = []
  class OpenSocket extends FakeSocket {
    static OPEN = 1
    readyState = 1
    send(raw: string) { sent.push(JSON.parse(raw)) }
  }
  vi.stubGlobal('WebSocket', OpenSocket)
  vi.stubGlobal('fetch', async () => new Response('{"ticket":"t"}'))
  sessionStorage.setItem('token', 'x')
  realtimeClient.connectStaff()
  await new Promise((done) => setTimeout(done))
  realtimeClient.subscribe(['area:1'])
  realtimeClient.subscribe(['area:1'])
  realtimeClient.unsubscribe(['area:1'])
  const seen = vi.fn()
  const off = realtimeClient.on('line.ready', seen)
  FakeSocket.last.onmessage!({ data: JSON.stringify({ event: 'line.ready', data: { lineId: 1 } }) })
  expect(seen.mock.calls[0][0]).toEqual({ lineId: 1 })
  off()
  expect(sent).toEqual([{ type: 'subscribe', rooms: ['area:1'] }])
  realtimeClient.unsubscribe(['area:1'])
  expect(sent.filter((m) => m.type === 'unsubscribe')).toEqual([{ type: 'unsubscribe', rooms: ['area:1'] }])
})
