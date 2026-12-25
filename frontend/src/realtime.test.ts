// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { realtimeClient } from './realtime'

class FakeSocket {
  static last: FakeSocket
  onopen?: () => void
  onclose?: () => void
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
