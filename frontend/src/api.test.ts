import { afterEach, expect, it, vi } from 'vitest'
import { api } from './api'

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('mạng treo: lệnh đọc dừng khi hết giờ và báo lỗi, kể cả treo lúc đang nhận nội dung; lệnh ghi không tự ngắt', async () => {
  const timer = new AbortController()
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timer.signal)
  const hang = (signal?: AbortSignal | null) => new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)))
  const fetchMock = vi.fn((path: string, init: RequestInit) => path.endsWith('/body')
    ? Promise.resolve({ ok: true, status: 200, json: () => hang(init.signal) })
    : hang(init.signal))
  vi.stubGlobal('fetch', fetchMock)
  const reads = Promise.allSettled([api('/head'), api('/body'), api('/own-signal', { signal: new AbortController().signal })])
  void api('/write', { method: 'PATCH' })
  await new Promise((done) => setTimeout(done)) // để /body kịp sang bước đọc nội dung
  timer.abort()
  for (const r of await reads) expect(r).toMatchObject({ status: 'rejected', reason: { message: 'Không kết nối được máy chủ' } })
  expect(fetchMock.mock.calls[3][1].signal).toBeUndefined()
})
