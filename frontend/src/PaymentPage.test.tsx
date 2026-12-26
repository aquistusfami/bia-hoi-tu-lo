// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PaymentPage } from './PaymentPage'
import { useRealtimeEvent } from './realtime'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const api = vi.hoisted(() => vi.fn())
const ApiError = vi.hoisted(() => class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: unknown
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
})
vi.mock('./api', () => ({ api, ApiError }))
vi.mock('./realtime', () => ({ useRealtimeRooms: vi.fn(), useRealtimeEvent: vi.fn(), createIdempotencyKey: () => crypto.randomUUID() }))

let host: HTMLDivElement
let root: Root
const bill = { lines: [], subtotal: 100000, discountAmount: 0, amountDue: 100000, paid: 0, remaining: 100000 }
const prebill = { ...bill, sessionStatus: 'AWAITING_PAYMENT', at: '2026-12-25T03:00:00.000Z', lineVersion: 1 }
const invoice = { ...bill, id: 1, code: 'HD1', status: 'OPEN', splitMode: 'EQUAL', payments: [] }
const supervisorPath = '/accounts/supervisors?onDuty=true'
let responses: Record<string, unknown>

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  responses = {
    '/checkout/sessions': [{ id: 1, tables: ['A01'], status: 'SERVING', guestCount: 2, openedAt: new Date().toISOString() }],
    '/checkout/seller': null,
    '/discount-limit': { maxPercent: 5, maxAmount: 50000 },
    '/sessions/1/request-payment': { unserved: [] },
    '/sessions/1/returnable-lines': [],
    '/sessions/1/prebill': { ...bill, sessionStatus: 'AWAITING_PAYMENT', at: new Date().toISOString() },
    '/sessions/1/invoice': { invoices: [invoice] },
    [supervisorPath]: [{ id: 2, fullName: 'Bình' }],
  }
  api.mockReset().mockImplementation(async (path: string) => responses[path])
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function click(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.startsWith(label))
  await act(async () => button!.click())
}

async function requestPayment(canCollect = true) {
  await act(async () => root.render(<PaymentPage canCollect={canCollect} isSupervisor={false} initialSessionId={1} />))
  await click('Yêu cầu thanh toán')
}

it('BR-E01: yêu cầu đã ghi nhận, món chưa phục vụ chỉ chặn tạm tính', async () => {
  responses['/sessions/1/request-payment'] = { unserved: [{ orderLineId: 3, qty: 2, item: 'Nem', status: 'SENT' }] }
  await requestPayment()
  expect(host.textContent).toContain('Bàn đang chờ thanh toán')
  expect(host.textContent).toContain('2 × Nem')
  expect(api.mock.calls.flat()).not.toContain('/sessions/1/prebill')
})

it('BR-E16: tạm tính không còn gì phải thu thì đóng phiên được ngay', async () => {
  responses['/sessions/1/prebill'] = { ...prebill, subtotal: 0, amountDue: 0, remaining: 0 }
  responses['/sessions/1/invoice'] = { invoices: [] }
  await requestPayment()
  expect(host.textContent).not.toContain('Thanh toán 0')
  await click('Khách đã rời, đóng phiên')
  const paths = api.mock.calls.map((c) => c[0])
  expect(paths.indexOf('/sessions/1/close')).toBeGreaterThan(paths.indexOf('/sessions/1/invoice'))
})

it.each([['SPLIT_TOTAL_DECREASED', true], ['RETURN_PENDING', false]])('BR-E16: hóa đơn báo %s thì đóng phiên: %s', async (code, closes) => {
  responses['/sessions/1/prebill'] = { ...prebill, subtotal: 0, amountDue: 0, remaining: 0 }
  api.mockImplementation(async (path: string) => {
    if (path === '/sessions/1/invoice') throw new ApiError('Không lập được hóa đơn', 409, code)
    return responses[path]
  })
  await requestPayment()
  await click('Khách đã rời, đóng phiên')
  expect(api.mock.calls.some((c) => c[0] === '/sessions/1/close')).toBe(closes)
})

it.each(['EQUAL', 'BY_AMOUNT'])('BR-E07: %s không hiện bảng món trống, vẫn có tổng tiền', async (splitMode) => {
  responses['/sessions/1/invoice'] = { invoices: [{ ...invoice, splitMode }] }
  await requestPayment()
  await click('Thanh toán ')
  expect(host.querySelector('.invoice table')).toBeNull()
  expect(host.querySelector('.invoice .totals')?.textContent).toContain('Còn phải trả')
})

it.each([true, false])('BR-E13: duyệt giảm giá khi có quản ca nhận ca = %s', async (onDuty) => {
  if (!onDuty) responses[supervisorPath] = []
  await requestPayment()
  await click('Thanh toán ')
  await click('Giảm giá…')
  const input = host.querySelector<HTMLInputElement>('.invoice .card-inner input[type=number]')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '10')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.textContent).not.toContain('P05')
  expect(host.textContent).toContain(onDuty ? 'Bình' : 'Chưa có quản ca')
  expect(!!host.querySelector('input[name=pin]')).toBe(onDuty)
  expect(host.querySelector<HTMLButtonElement>('.card-inner button:not([type])')!.disabled).toBe(!onDuty)
})

it('BR-E14: đóng phiên xóa bàn khỏi cả danh sách thanh toán và hủy món', async () => {
  responses['/sessions/1/invoice'] = { invoices: [{ ...invoice, status: 'PAID', remaining: 0, paid: 100000 }] }
  await requestPayment()
  await click('Thanh toán ')
  expect(host.querySelector('option[value="1"]')?.textContent).toContain('A01')
  responses['/checkout/sessions'] = []
  await click('Khách đã rời')
  expect(host.textContent).not.toContain('A01')
  expect(host.querySelector('select[aria-label="Chọn bàn để hủy món"]')).toBeTruthy()
})

async function refreshCancelList() {
  await act(async () => host.querySelector<HTMLSelectElement>('select[aria-label="Chọn bàn để hủy món"]')!.focus())
  expect(api.mock.calls.at(-1)?.[0]).toBe('/checkout/sessions')
}

it('hiển thị lỗi tải danh sách hủy món khi đang xem chi tiết thanh toán', async () => {
  await requestPayment()
  api.mockRejectedValueOnce(new Error('Lỗi tải danh sách bàn'))
  await refreshCancelList()
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('Lỗi tải danh sách bàn')
})

it('BR-E14: phản hồi cũ không đưa bàn đã đóng trở lại danh sách hủy món', async () => {
  responses['/sessions/1/invoice'] = { invoices: [{ ...invoice, status: 'PAID', remaining: 0, paid: 100000 }] }
  await requestPayment()
  await click('Thanh toán ')
  const stale = responses['/checkout/sessions']
  let resolve!: (rows: unknown) => void
  api.mockReturnValueOnce(new Promise((done) => { resolve = done }))
  await refreshCancelList()
  responses['/checkout/sessions'] = []
  await click('Khách đã rời')
  await act(async () => resolve(stale))
  expect(host.textContent).not.toContain('A01')
})

it('BR-E16: ghi thất thu xong thì bỏ bàn khỏi cả hai danh sách ngay và giữ thông báo', async () => {
  responses['/accounts/supervisors'] = [{ id: 2, fullName: 'Bình' }]
  responses['/sessions/1/write-off'] = { writtenOffAmount: 100000, invoices: [{ code: 'HD1', writtenOff: 100000 }] }
  await requestPayment()
  await click('Khách bỏ về')
  host.querySelector<HTMLTextAreaElement>('textarea[name=reason]')!.value = 'Khách đã rời quán'
  host.querySelector<HTMLSelectElement>('select[name=supervisorId]')!.value = '2'
  host.querySelector<HTMLInputElement>('input[name=pin]')!.value = '1234'
  // Giữ yêu cầu tải lại đang chờ để kiểm tra cập nhật ngay trên máy thu ngân.
  responses['/checkout/sessions'] = new Promise(() => {})
  await click('Quản ca duyệt thất thu')
  expect(host.textContent).toContain('Đã đóng phiên thất thu')
  expect(host.textContent).toContain('HD1')
  expect(host.querySelector('select[aria-label="Chọn bàn để hủy món"] option[value="1"]')).toBeNull()
  expect(host.textContent).toContain('Không có bàn đang phục vụ')
  expect(host.textContent).not.toContain('A01')
})

it('UC-E03: tổng cả bàn giữ nguyên khi chọn hóa đơn, khoản chờ chưa tính là đã thu', async () => {
  responses['/sessions/1/invoice'] = { invoices: [
    { ...invoice, status: 'PAID', paid: 100000, remaining: 0 },
    { ...invoice, id: 2, code: 'HD2', payments: [{ id: 3, method: 'BANK_TRANSFER', status: 'PENDING', amount: 40000 }] },
  ] }
  await requestPayment()
  await click('Thanh toán')
  const summary = host.querySelector('.checkout-summary')!
  expect(summary.textContent).toContain('Tổng cả bàn200.000đĐã thu100.000đCòn lại100.000đ')
  expect(summary.textContent).toContain('Chờ xác nhận 40.000đ')
  expect(host.querySelector('.invoice-detail > :not([hidden]) h3')?.textContent).toContain('HD2')
  await click('HD1')
  expect(host.querySelector('.invoice-detail > :not([hidden]) h3')?.textContent).toContain('HD1')
  expect(host.querySelectorAll('.invoice-detail > :not([hidden])')).toHaveLength(1)
  expect(host.querySelector('details.exceptions')?.hasAttribute('open')).toBe(false)
})

it('BR-E09: mở lại bàn cộng hóa đơn đã trả đủ vào tổng bàn nhưng không thu lần nữa', async () => {
  responses['/sessions/1/invoice'] = { settledTotal: 135000, invoices: [invoice] }
  await requestPayment()
  await click('Thanh toán ')
  expect(host.querySelector('.checkout-summary')?.textContent).toContain('Tổng cả bàn235.000đĐã thu135.000đCòn lại100.000đ')
  expect(host.textContent).toContain('Khách đưa đủ 100.000đ')
})

it('BR-E05: giữ tạm tính khi kiểm tra lỗi mạng, kiểm tra lại khi có mạng và theo định kỳ', async () => {
  vi.useFakeTimers()
  try {
    responses['/sessions/1/prebill'] = prebill
    await requestPayment()
    expect(host.textContent).toContain('Tạm tính lúc')

    api.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(api).toHaveBeenLastCalledWith('/sessions/1/prebill', expect.anything())
    expect(host.textContent).toContain('Tạm tính lúc')
    expect(host.textContent).not.toContain('không còn dùng được')

    const warning = 'Chưa xác minh được phiếu tạm tính'
    expect(host.textContent).not.toContain(warning)
    api.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    api.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(host.textContent).toContain(warning)
    expect(host.textContent).toContain('Tạm tính lúc')

    api.mockClear()
    await act(async () => { window.dispatchEvent(new Event('online')) })
    expect(api).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('Tạm tính lúc')

    expect(host.textContent).not.toContain(warning)

    // Máy khác vừa thu một phần: phiếu hiện số mới, không bắt kiểm đồ lại.
    responses['/sessions/1/prebill'] = { ...prebill, paid: 40000, remaining: 60000 }
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(host.textContent).toContain('đã thu 40.000đ, còn 60.000đ')
    expect(host.textContent).toContain('Thanh toán 60.000đ')

    responses['/sessions/1/prebill'] = { ...prebill, lineVersion: 2 }
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(host.textContent).toContain('Phiếu tạm tính trước đó không còn dùng được')
    expect(host.textContent).not.toContain('Tạm tính lúc')
  } finally {
    vi.useRealTimers()
  }
})

it('BR-E05: máy chủ trả lỗi khi kiểm tra thì cảnh báo ngay, vẫn giữ phiếu', async () => {
  vi.useFakeTimers()
  try {
    responses['/sessions/1/prebill'] = prebill
    await requestPayment()
    api.mockRejectedValueOnce(new ApiError('Lỗi máy chủ', 500))
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(host.textContent).toContain('Chưa xác minh được phiếu tạm tính')
    expect(host.textContent).toContain('Tạm tính lúc')
    expect(host.textContent).not.toContain('không còn dùng được')
  } finally {
    vi.useRealTimers()
  }
})

it('BR-E05: hết phiên đăng nhập khi kiểm tra thì báo đăng nhập lại, vẫn giữ phiếu', async () => {
  vi.useFakeTimers()
  try {
    responses['/sessions/1/prebill'] = prebill
    await requestPayment()
    api.mockRejectedValueOnce(new ApiError('Unauthorized', 401))
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000) })
    expect(host.textContent).toContain('Hãy đăng nhập lại')
    expect(host.textContent).toContain('Tạm tính lúc')
    api.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    api.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect(host.textContent).toContain('Hãy đăng nhập lại')
    expect(host.textContent).not.toContain('Chưa xác minh được phiếu tạm tính. Số tiền')
  } finally {
    vi.useRealTimers()
  }
})

it('BR-E09: bấm bàn phím số nhập tiền khách đưa, hiện tiền thừa, gửi đúng số tiền', async () => {
  const paid = { ...invoice, status: 'PAID', paid: 100000, remaining: 0 }
  responses['/invoices/1/payments'] = { invoice: paid, change: 50000 }
  await requestPayment()
  await click('Thanh toán ')
  for (const key of ['1', '5', '0', '000']) await act(async () => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === key)!.click())
  expect(host.querySelector<HTMLInputElement>('.money')!.value).toBe('150.000')
  expect(host.querySelector('.change')?.textContent).toContain('50.000đ')
  await click('Xác nhận thu tiền')
  const [, init] = api.mock.calls.find(([path]) => path === '/invoices/1/payments')!
  expect(JSON.parse(init.body)).toMatchObject({ method: 'CASH', tendered: 150000 })
})

it('UC-E02: tờ in hóa đơn có số hóa đơn, bàn, thuế và tiền thừa', async () => {
  vi.stubGlobal('print', vi.fn())
  responses['/sessions/1/invoice'] = { invoices: [{
    ...invoice, status: 'PAID', paid: 100000, remaining: 0, issuedAt: new Date().toISOString(),
    lines: [ // hai lượt gọi cùng món in thành một dòng
      { orderLineId: 1, name: 'Nem (Đĩa)', quantity: 1, unitPrice: 50000, amount: 50000 },
      { orderLineId: 2, name: 'Nem (Đĩa)', quantity: 1, unitPrice: 50000, amount: 50000 },
    ],
    taxLines: [{ taxGroupId: 1, rate: 8, taxAmount: 7407, netAmount: 92593 }],
    payments: [{ id: 3, method: 'CASH', status: 'SUCCEEDED', amount: 100000, tenderedAmount: 150000, changeAmount: 50000, excessAmount: 0 }],
  }] }
  await requestPayment()
  await click('Thanh toán ')
  await click('In hóa đơn')
  const paper = document.querySelector('.receipt')!.textContent
  for (const text of ['HÓA ĐƠN THANH TOÁN', 'HD1', 'A01', '2 × 50.000', 'Thuế 8% trên 92.593đ7.407đ', 'Tiền mặt150.000đ', 'Tiền thừa trả khách50.000đ']) expect(paper).toContain(text)
  expect(paper).not.toContain('CHƯA THANH TOÁN')
  vi.unstubAllGlobals()
})

it('BR-E09: bấm 000 làm số tiền quá 9 chữ số thì giữ nguyên số cũ', async () => {
  await requestPayment()
  await click('Thanh toán ')
  const press = (key: string) => act(async () => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === key)!.click())
  for (const key of ['1', '5', '0', '0', '000', '000']) await press(key)
  expect(host.querySelector<HTMLInputElement>('.money')!.value).toBe('1.500.000')
  await press('2')
  expect(host.querySelector<HTMLInputElement>('.money')!.value).toBe('15.000.002')
})

it('BR-E09: dán số có ký tự lạ thì không nhận, gõ 0 đầu thì bỏ', async () => {
  await requestPayment()
  await click('Thanh toán ')
  const money = host.querySelector<HTMLInputElement>('.money')!
  const fill = (value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(money, value)
    money.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await fill('150.000')
  expect(money.value).toBe('150.000')
  await fill('150000,00')
  expect(money.value).toBe('150.000')
  await fill('')
  await fill('0')
  for (const key of ['1', '5', '0', '000']) await act(async () => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === key)!.click())
  expect(money.value).toBe('150.000')
})

it('BR-E04: tờ in ghi riêng tiền chai trả lại từ két', async () => {
  vi.stubGlobal('print', vi.fn())
  responses['/sessions/1/invoice'] = { invoices: [{
    ...invoice, splitMode: 'NONE', status: 'PAID', subtotal: 285000, amountDue: 285000, paid: 285000, remaining: 0, issuedAt: new Date().toISOString(),
    lines: [{ orderLineId: 1, name: 'Bia Hà Nội (két)', quantity: 1, unitPrice: 380000, amount: 285000 }],
    taxLines: [], payments: [],
  }] }
  await requestPayment()
  await click('Thanh toán ')
  await click('In hóa đơn')
  expect(document.querySelector('.receipt')!.textContent).toContain('1 × 380.000380.000Trừ chai trả lại-95.000')
  vi.unstubAllGlobals()
})

it('BR-E12: mất phản hồi rồi đổi sang tiền mặt là lần ghi khác, bấm lại y hệt thì giữ mã chống trùng', async () => {
  responses['/sessions/1/invoice'] = { invoices: [{ ...invoice, splitMode: 'NONE' }] }
  const sent: { method: string; requestKey: string; invoiceVersion: number }[] = []
  await requestPayment()
  await click('Thanh toán')
  api.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/invoices/1') throw new TypeError('Failed to fetch') // vẫn mất mạng
    if (path !== '/invoices/1/payments') return responses[path]
    sent.push(JSON.parse(String(init!.body)))
    throw new TypeError('Failed to fetch')
  })
  await click('Chuyển khoản')
  const submit = () => act(async () => host.querySelector<HTMLInputElement>('input.money')!.form!.requestSubmit())
  await submit()
  await submit()
  await click('Tiền mặt')
  await click('Khách đưa đủ')
  await submit()
  expect(sent.map((s) => s.method)).toEqual(['BANK_TRANSFER', 'BANK_TRANSFER', 'CASH'])
  expect(sent[1].requestKey).toBe(sent[0].requestKey)
  expect(sent[2].requestKey).not.toBe(sent[0].requestKey)
  expect(sent[2].invoiceVersion).toBe(sent[0].invoiceVersion) // khoản cũ đã ghi thì máy chủ trả 409, không thu trùng
})

it('BR-E09: dán số có phần lẻ hoặc chấm sai chỗ thì chặn, không nhân số tiền lên', async () => {
  await requestPayment()
  await click('Thanh toán ')
  const money = host.querySelector<HTMLInputElement>('.money')!
  const blocked = (text: string) => {
    const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => text } })
    act(() => { money.dispatchEvent(e) })
    return e.defaultPrevented
  }
  expect(['150000.00', '150000,00', '150000.000đ', '1500.000'].map(blocked)).toEqual([true, true, true, true])
  expect(['150000', '150.000', ' 1.500.000 đ '].map(blocked)).toEqual([false, false, false])
})

it('BR-E12: khoản đã ghi mà mất phản hồi thì tải lại hóa đơn, bắt nhập lại, khoản bằng tiền sau đó là khoản mới', async () => {
  const open = { ...invoice, splitMode: 'NONE', version: 1 }
  responses['/sessions/1/invoice'] = { invoices: [open] }
  responses['/invoices/1'] = { ...open, version: 2, status: 'PARTIALLY_PAID', paid: 50000, remaining: open.remaining - 50000 }
  const sent: { requestKey: string; invoiceVersion: number }[] = []
  await requestPayment()
  await click('Thanh toán')
  responses['/sessions/1/invoice'] = { invoices: [responses['/invoices/1']] }
  api.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path !== '/invoices/1/payments') return responses[path]
    sent.push(JSON.parse(String(init!.body)))
    throw new TypeError('Failed to fetch')
  })
  const money = () => host.querySelector<HTMLInputElement>('input.money')!
  const pay = async () => {
    for (const key of ['5', '0', '000']) await act(async () => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === key)!.click())
    await act(async () => money().form!.requestSubmit())
  }
  await pay()
  expect(money().value).toBe('')
  expect(host.textContent).toContain('có thể khoản vừa gửi đã được ghi')
  await pay()
  expect(sent.map((s) => s.invoiceVersion)).toEqual([1, 2])
  expect(sent[1].requestKey).not.toBe(sent[0].requestKey)
})

it('BR-E09: khoản trả nốt đã ghi mà mất phản hồi thì vẫn hiện đúng tiền thừa phải trả khách', async () => {
  const open = { ...invoice, splitMode: 'NONE', version: 1 }
  responses['/sessions/1/invoice'] = { invoices: [open] }
  await requestPayment()
  await click('Thanh toán')
  const payment = { id: 21, method: 'CASH', status: 'SUCCEEDED', amount: open.remaining, excessAmount: 0, excessStatus: null, tenderedAmount: 5000000, changeAmount: 5000000 - open.remaining }
  api.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/invoices/1/payments') {
      const { requestKey } = JSON.parse(String(init!.body))
      const paid = { ...open, version: 2, status: 'PAID', paid: open.remaining, remaining: 0, payments: [{ ...payment, requestKey }] }
      responses['/invoices/1'] = paid
      responses['/sessions/1/invoice'] = { invoices: [paid] }
      throw new TypeError('Failed to fetch')
    }
    return responses[path]
  })
  for (const key of ['5', '000', '000']) await act(async () => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === key)!.click())
  await act(async () => host.querySelector<HTMLInputElement>('input.money')!.form!.requestSubmit())
  expect(host.querySelector('.change.back')!.textContent).toContain((5000000 - open.remaining).toLocaleString('vi-VN'))
})

it('BR-E09: hóa đơn đổi khi chưa gửi khoản nào thì giữ số tiền khách đưa đang nhập', async () => {
  const open = { ...invoice, splitMode: 'NONE', version: 1, payments: [{ id: 8, method: 'BANK_TRANSFER', status: 'PENDING', amount: 10000 }] }
  responses['/sessions/1/invoice'] = { invoices: [open] }
  responses['/payments/8/confirm'] = { invoice: { ...open, version: 2, payments: [] }, change: null }
  await requestPayment()
  await click('Thanh toán')
  for (const key of ['5', '0', '000']) await act(async () => Array.from(host.querySelectorAll('button')).find((b) => b.textContent === key)!.click())
  await click('Đã nhận')
  expect(api.mock.calls.some(([path]) => path === '/payments/8/confirm')).toBe(true)
  expect(host.querySelector<HTMLInputElement>('input.money')!.value).toBe('50.000')
})

it('BR-E12: máy khác vừa tách hóa đơn thì tải lại mọi hóa đơn, không báo đã thanh toán đủ', async () => {
  const open = { ...invoice, splitMode: 'NONE', version: 1 }
  responses['/sessions/1/invoice'] = { invoices: [open] }
  await requestPayment()
  await click('Thanh toán')
  const half = { ...open, splitMode: 'EQUAL', version: 2, subtotal: 50000, amountDue: 50000, remaining: 50000 }
  const other = { ...half, id: 2, code: 'HD2', version: 0 }
  responses['/invoices/1'] = half
  responses['/sessions/1/invoice'] = { invoices: [half, other] }
  let taken = false
  api.mockImplementation(async (path: string) => {
    if (path !== '/invoices/1/payments') return responses[path]
    if (!taken) { taken = true; throw new ApiError('Hóa đơn vừa được thu ngân khác cập nhật', 409, 'INVOICE_CHANGED') }
    return { invoice: { ...half, version: 3, status: 'PAID', paid: 50000, remaining: 0 }, change: 0 }
  })
  const pay = async () => {
    for (const key of ['5', '0', '000']) await act(async () => Array.from(host.querySelectorAll('.invoice-detail > :not([hidden]) button')).find((b) => b.textContent === key)!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await act(async () => host.querySelector<HTMLInputElement>('.invoice-detail > :not([hidden]) input.money')!.form!.requestSubmit())
  }
  await pay()
  expect(host.querySelector('.checkout-summary')?.textContent).toContain('Còn lại100.000đ')
  await pay()
  expect(host.querySelector('.checkout-summary')?.textContent).toContain('Còn lại50.000đ')
  expect(host.textContent).not.toContain('Đã thanh toán đủ')
})

const lon = { lineId: 3, menuItemName: 'Bia lon', saleUnitName: 'lon', returnable: true, byBottle: false, bottlesPerUnit: null, qtyServed: 4, qtyWaived: 0, qtyReturned: 0, bottlesReturned: 0, maxReturn: 4, version: 6, lineVersion: 5, pending: null }
const called = (path: string) => api.mock.calls.filter(([p]) => p === path).length

it('BR-E02: phục vụ đã kiểm đồ thì thu ngân mở bàn vào thẳng tạm tính', async () => {
  responses['/checkout/sessions'] = [{ id: 1, tables: ['A01'], status: 'AWAITING_PAYMENT', guestCount: 2, openedAt: new Date().toISOString(), itemsCheckedBy: 'Lan' }]
  responses['/sessions/1/returnable-lines'] = [lon]
  responses['/sessions/1/request-payment'] = { unserved: [], itemsChecked: true }
  await act(async () => root.render(<PaymentPage canCollect isSupervisor={false} initialSessionId={1} />))
  expect(host.textContent).not.toContain('Kiểm đồ với khách')
  expect(host.textContent).toContain('Tạm tính lúc')
  await click('Danh sách bàn')
  expect(host.textContent).toContain('Đã kiểm đồ: Lan')
})

it('BR-E02: chưa kiểm đồ thì phải bấm Đã kiểm đồ, ghi lại rồi mới lập tạm tính', async () => {
  responses['/sessions/1/returnable-lines'] = [lon]
  await requestPayment(false)
  expect(called('/sessions/1/prebill')).toBe(0)
  await click('Đã kiểm đồ')
  expect(called('/sessions/1/items-checked')).toBe(1)
  expect(host.textContent).toContain('Tạm tính lúc')
})

it('BR-E02: bàn chỉ có đồ ăn vẫn phải đọc món cho khách xác nhận, không có ô nhập số trả', async () => {
  responses['/sessions/1/returnable-lines'] = [{ ...lon, menuItemName: 'Lạc rang', saleUnitName: 'đĩa', returnable: false, maxReturn: 0 }]
  await requestPayment(false)
  expect(host.textContent).toContain('Lạc rang')
  expect(host.querySelector('[aria-label="Thêm 1"]')).toBeNull()
  expect(host.textContent).not.toContain('Gửi quầy xác nhận')
  expect(called('/sessions/1/prebill')).toBe(0)
})

it('BR-E02: gọi nhiều lần thì gộp một món, phiếu kiểm đồ ghi từng lượt và không có giá; đồ trả trừ từ lượt sau', async () => {
  responses['/sessions/1/returnable-lines'] = [
    { ...lon, sentAt: '2026-12-25T11:43:00.000Z' },
    { ...lon, lineId: 4, version: 7, qtyServed: 3, maxReturn: 3, sentAt: '2026-12-25T12:10:00.000Z' },
  ]
  await requestPayment(false)
  expect(host.querySelectorAll('.return-line')).toHaveLength(1)
  expect(host.textContent).toContain('Đã phục vụ 7')
  expect(host.textContent).toContain('2 lượt gọi')
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  await click('In phiếu kiểm đồ')
  const slip = document.querySelector('.receipt')!.textContent!
  expect(print).toHaveBeenCalledOnce()
  expect(slip).toContain('PHIẾU KIỂM ĐỒ')
  expect(slip).toContain('Bia lon (lon)7')
  expect(slip.match(/Gọi lúc/g)).toHaveLength(2)
  expect(slip).not.toMatch(/đ\b|₫|000/)
  await act(async () => window.dispatchEvent(new Event('afterprint')))
  for (let i = 0; i < 4; i++) await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Thêm 1"]')!.click())
  await click('Gửi quầy xác nhận')
  const [, init] = api.mock.calls.find(([p]) => p === '/sessions/1/return-requests')!
  expect(JSON.parse(init.body).lines).toEqual([{ orderLineId: 4, quantity: 3, version: 7 }, { orderLineId: 3, quantity: 1, version: 6 }])
  print.mockRestore()
})

it('UC-E01: gửi trả đồ mà mất phản hồi thì bỏ số đang chọn, bấm lại không trừ sang lượt gọi trước', async () => {
  const line = { menuItemName: 'Bia Tiger', saleUnitName: 'chai', returnable: true, byBottle: false, bottlesPerUnit: null, qtyServed: 2, qtyWaived: 0, qtyReturned: 0, bottlesReturned: 0, maxReturn: 2, lineVersion: 1 }
  const [first, second] = [{ ...line, lineId: 3, version: 6, sentAt: '2026-12-24T11:00:00Z', pending: null }, { ...line, lineId: 4, version: 7, sentAt: '2026-12-24T12:00:00Z', pending: null }]
  responses['/sessions/1/request-payment'] = { unserved: [], itemsChecked: false }
  responses['/sessions/1/returnable-lines'] = [first, second]
  await requestPayment()
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Thêm 1"]')!.click())
  responses['/sessions/1/returnable-lines'] = [first, { ...second, pending: { id: 9, quantity: 1, requestedBy: 'Lan', createdAt: '2026-12-24T13:00:00Z' } }]
  api.mockImplementation(async (path: string) => {
    if (path === '/sessions/1/return-requests') throw new TypeError('Failed to fetch')
    return responses[path]
  })
  await click('Gửi quầy xác nhận')
  await act(async () => { await new Promise((r) => setTimeout(r)) })
  expect(host.textContent).toContain('Chờ quầy bia xác nhận 1 chai')
  expect([...host.querySelectorAll('button')].find((b) => b.textContent === 'Gửi quầy xác nhận')!.disabled).toBe(true)
})

it('BR-E05: máy khác vừa giảm giá thì không in số cũ, hiện số mới', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  await requestPayment()
  responses['/sessions/1/prebill'] = { ...prebill, discountAmount: 10000, amountDue: 90000, remaining: 90000 }
  api.mockImplementation(async (path: string) => {
    if (path === '/sessions/1/prebill/prints') throw new ApiError('Máy khác vừa đổi giảm giá', 409, 'PREBILL_AMOUNT_CHANGED')
    return responses[path]
  })
  await click('In tạm tính')
  expect(print).not.toHaveBeenCalled()
  expect(host.textContent).toContain('90.000đ')
  print.mockRestore()
})

it('BR-E05: in tạm tính lần hai ghi In lần 2; máy chủ không đếm được thì không in', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  await requestPayment()
  responses['/sessions/1/prebill/prints'] = { printNo: 1 }
  await click('In tạm tính')
  expect(document.querySelector('.receipt')!.textContent).not.toContain('In lần')
  await act(async () => window.dispatchEvent(new Event('afterprint')))
  responses['/sessions/1/prebill/prints'] = { printNo: 2 }
  await click('In tạm tính')
  expect(document.querySelector('.receipt')!.textContent).toContain('In lần 2')
  await act(async () => window.dispatchEvent(new Event('afterprint')))
  api.mockImplementation(async (path: string) => {
    if (path === '/sessions/1/prebill/prints') throw new Error('Mất kết nối')
    return responses[path]
  })
  await click('In tạm tính')
  expect(print).toHaveBeenCalledTimes(2)
  expect(host.textContent).toContain('Mất kết nối')
  print.mockRestore()
})

it('BR-E02: thu ngân đợi phục vụ kiểm đồ; kiểm hộ thì gửi PIN quản ca', async () => {
  responses['/sessions/1/returnable-lines'] = [lon]
  await requestPayment()
  expect(host.textContent).toContain('Phục vụ đang kiểm đồ với khách tại bàn')
  expect(called('/sessions/1/items-checked')).toBe(0)
  host.querySelector<HTMLSelectElement>('[name="supervisorId"]')!.value = '2'
  const pin = host.querySelector<HTMLInputElement>('[name="pin"]')!
  pin.value = '2468'
  await act(async () => pin.form!.requestSubmit())
  const [, init] = api.mock.calls.find(([p]) => p === '/sessions/1/items-checked')!
  expect(JSON.parse(init.body)).toEqual({ lineVersion: 5, supervisorId: 2, pin: '2468' })
  expect(pin.value).toBe('')
  expect(host.textContent).toContain('Tạm tính lúc')
})

it('BR-E02: máy chủ từ chối ghi kiểm đồ thì chưa lập tạm tính', async () => {
  responses['/sessions/1/returnable-lines'] = [lon]
  await requestPayment(false)
  api.mockImplementation(async (path: string) => {
    if (path === '/sessions/1/items-checked') throw new ApiError('Còn đồ trả chờ quầy bia xác nhận', 409, 'RETURN_PENDING')
    return responses[path]
  })
  await click('Đã kiểm đồ')
  expect(host.textContent).toContain('Còn đồ trả chờ quầy bia xác nhận')
  expect(called('/sessions/1/prebill')).toBe(0)
})

it('BR-E02: đang mở bàn thì tự sang tạm tính khi phục vụ kiểm đồ xong ở máy khác', async () => {
  responses['/sessions/1/returnable-lines'] = [lon]
  await requestPayment()
  const handler = vi.mocked(useRealtimeEvent).mock.calls.filter(([e, h]) => e === 'session.items_checked' && h.length === 1).at(-1)![1]
  await act(async () => handler({ sessionId: 2 }))
  expect(called('/sessions/1/prebill')).toBe(0)
  await act(async () => handler({ sessionId: 1 }))
  expect(host.textContent).toContain('Tạm tính lúc')
  expect(called('/sessions/1/items-checked')).toBe(0)
})

it('BR-E16: khách bỏ về trước khi kiểm đồ thì vẫn ghi thất thu được, đúng số máy chủ tính', async () => {
  responses['/sessions/1/returnable-lines'] = [lon]
  responses['/accounts/supervisors'] = [{ id: 2, fullName: 'Bình' }]
  responses['/sessions/1/write-off'] = { amount: 0, writtenOffAmount: 60000, invoices: [{ code: 'HD1', writtenOff: 60000 }] }
  await requestPayment()
  expect(called('/sessions/1/prebill')).toBe(0)
  await click('Khách bỏ về')
  expect(host.textContent).toContain('Số còn phải trả 0đ')
  api.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === '/sessions/1/write-off' && init?.method === 'POST') throw new ApiError('Số vừa đổi', 409, 'WRITE_OFF_AMOUNT_CHANGED', { amount: 65000 })
    return responses[path]
  })
  host.querySelector<HTMLTextAreaElement>('textarea[name=reason]')!.value = 'Khách đã rời quán'
  host.querySelector<HTMLSelectElement>('form.card select[name=supervisorId]')!.value = '2'
  host.querySelector<HTMLInputElement>('form.card input[name=pin]')!.value = '1234'
  await click('Quản ca duyệt thất thu')
  const sent = () => JSON.parse(api.mock.calls.filter(([p, i]) => p === '/sessions/1/write-off' && i?.method === 'POST').at(-1)![1].body)
  expect(sent()).toMatchObject({ expectedAmount: 0 })
  // Máy chủ tính ra số khác: hiện số đó, duyệt lại thì gửi đúng số mới.
  expect(host.textContent).toContain('Số còn phải trả 65.000đ')
  api.mockImplementation(async (path: string) => responses[path])
  host.querySelector<HTMLInputElement>('form.card input[name=pin]')!.value = '1234'
  await click('Quản ca duyệt thất thu')
  expect(sent()).toMatchObject({ expectedAmount: 65000 })
  expect(host.textContent).toContain('Đã đóng phiên thất thu')
})

it('BR-E02: đang nhập dở đồ trả mà máy khác kiểm xong thì giữ số đang nhập', async () => {
  responses['/sessions/1/returnable-lines'] = [lon]
  await requestPayment()
  await act(async () => host.querySelector<HTMLButtonElement>('.return-line [aria-label="Thêm 1"]')!.click())
  const handler = vi.mocked(useRealtimeEvent).mock.calls.filter(([e, h]) => e === 'session.items_checked' && h.length === 1).at(-1)![1]
  await act(async () => handler({ sessionId: 1 }))
  expect(called('/sessions/1/prebill')).toBe(0)
  expect(host.textContent).toContain('Máy khác vừa xác nhận đã kiểm đồ')
  await click('Sang tạm tính')
  expect(host.textContent).toContain('Tạm tính lúc')
})

const fire = (event: string, payload = {}) => act(async () => { vi.mocked(useRealtimeEvent).mock.calls.filter(([e]) => e === event).at(-1)![1](payload) })
const add = (label: string) => act(async () => host.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.closest('.return-line')!.querySelector<HTMLButtonElement>('[aria-label="Thêm 1"]')!.click())
const typedOf = (label: string) => host.querySelector(`[aria-label="${label}"] output`)?.textContent
const waitingFor = { id: 9, quantity: 1, requestedBy: 'Lan', createdAt: '2026-12-25T13:00:00Z' }

it('UC-E01: quầy xác nhận món đầu khi đang nhập món thứ hai thì giữ số đang nhập, chưa tự xác nhận kiểm đồ', async () => {
  const coke = { ...lon, lineId: 4, menuItemName: 'Coca' }
  responses['/sessions/1/returnable-lines'] = [lon, coke]
  await requestPayment(false)
  await add('Số trả Bia lon (lon)')
  responses['/sessions/1/returnable-lines'] = [{ ...lon, pending: waitingFor }, coke]
  await click('Gửi quầy xác nhận')
  await add('Số trả Coca (lon)')
  responses['/sessions/1/returnable-lines'] = [{ ...lon, qtyReturned: 1, maxReturn: 3 }, coke]
  await fire('return.resolved')
  expect(typedOf('Số trả Coca (lon)')).toBe('1')
  expect(called('/sessions/1/items-checked')).toBe(0)
})

it('BR-E03: máy khác vừa ghi trả cùng món thì bỏ số đang nhập, không trừ sang lượt gọi khác', async () => {
  const [first, second] = [{ ...lon, sentAt: '2026-12-25T11:00:00Z' }, { ...lon, lineId: 4, sentAt: '2026-12-25T12:00:00Z' }]
  responses['/sessions/1/returnable-lines'] = [first, second]
  await requestPayment(false)
  await add('Số trả Bia lon (lon)')
  responses['/sessions/1/returnable-lines'] = [first, { ...second, pending: waitingFor }]
  await fire('return.changed')
  expect(typedOf('Số trả Bia lon (lon)')).toBe('0')
  expect(host.textContent).toContain('Hỏi lại khách rồi nhập lại số trả')
  expect([...host.querySelectorAll('button')].find((b) => b.textContent === 'Gửi quầy xác nhận')!.disabled).toBe(true)
})

it('BR-E02: số đang nhập vừa bị bỏ thì quầy xác nhận xong cũng không tự ghi đã kiểm đồ, lời nhắc vẫn còn', async () => {
  const coke = { ...lon, lineId: 4, menuItemName: 'Coca' }
  responses['/sessions/1/returnable-lines'] = [lon, coke]
  await requestPayment(false)
  await add('Số trả Bia lon (lon)')
  responses['/sessions/1/returnable-lines'] = [{ ...lon, pending: waitingFor }, coke]
  await click('Gửi quầy xác nhận')
  await add('Số trả Coca (lon)')
  responses['/sessions/1/returnable-lines'] = [{ ...lon, pending: waitingFor }, { ...coke, pending: waitingFor }]
  await fire('return.changed')
  responses['/sessions/1/returnable-lines'] = [{ ...lon, maxReturn: 3 }, { ...coke, maxReturn: 3 }]
  await fire('return.changed', { status: 'CONFIRMED', lineId: 4, quantity: 2, confirmedQty: 1 })
  expect(called('/sessions/1/items-checked')).toBe(0)
  expect(host.textContent).toContain('Hỏi lại khách')
  expect(host.textContent).toContain('Quầy bia chỉ nhận 1/2 lon Coca')
  await click('Đã kiểm đồ')
  expect(called('/sessions/1/items-checked')).toBe(1)
})

it('UC-E01: phản hồi cũ về muộn không ghi đè danh sách mới, không xóa số đang nhập', async () => {
  responses['/sessions/1/returnable-lines'] = [lon]
  await requestPayment()
  let late!: (rows: unknown) => void
  api.mockImplementationOnce(() => new Promise((resolve) => { late = resolve }))
  await fire('return.changed')
  responses['/sessions/1/returnable-lines'] = [{ ...lon, maxReturn: 3 }]
  await fire('return.resolved')
  await add('Số trả Bia lon (lon)')
  await act(async () => late([{ ...lon, pending: waitingFor }]))
  expect(host.textContent).not.toContain('Chờ quầy bia xác nhận 1')
  expect(typedOf('Số trả Bia lon (lon)')).toBe('1')
})

it('UC-E01 A5: rút yêu cầu trả thì không báo là quầy đã xác nhận', async () => {
  responses['/sessions/1/returnable-lines'] = [{ ...lon, pending: waitingFor }]
  await requestPayment()
  responses['/sessions/1/returnable-lines'] = [lon]
  await click('Rút yêu cầu')
  await fire('return.changed', { status: 'WITHDRAWN', lineId: 3 })
  expect(host.textContent).toContain('Đã rút yêu cầu trả')
  expect(host.textContent).not.toContain('Quầy bia đã xác nhận')
})
