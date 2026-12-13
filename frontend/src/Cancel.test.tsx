// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CancelItemForm } from './Cancel'

// Review #99: PIN quản ca dùng một lần (UC-G04, BR-G03). Gửi miễn tiền thất bại (ví dụ 409) thì form vẫn mở
// để sửa số lượng; PIN phải bị xóa để lần gửi sau bắt nhập lại.

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const line = {
  id: 7,
  status: 'SERVED',
  qtyOrdered: 3,
  qtyServed: 3,
  qtyCancelled: 0,
  qtyReturned: 0,
  qtyWaived: 0,
  version: 4,
  replacesId: null,
  saleUnit: { name: 'đĩa', menuItem: { name: 'Nem chua rán' } },
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function fill() {
  const reason = host.querySelector<HTMLSelectElement>('select[aria-label="Lý do"]')!
  const supervisor = host.querySelector<HTMLSelectElement>('select[name="supervisorId"]')!
  const pin = host.querySelector<HTMLInputElement>('input[name="pin"]')!
  act(() => {
    reason.value = 'Lỗi chất lượng'
    reason.dispatchEvent(new Event('change', { bubbles: true }))
  })
  supervisor.value = '9'
  pin.value = '2468'
  return { pin, form: host.querySelector('form')! }
}

describe('CancelItemForm miễn tiền (UC-C02 A7, UC-G04)', () => {
  it('xóa PIN ngay khi gửi, kể cả khi gửi thất bại; lần sau phải nhập lại', () => {
    const onSubmit = vi.fn() // nơi gọi báo lỗi 409, form vẫn mở
    act(() => {
      root.render(
        <CancelItemForm line={line} waive supervisors={[{ id: 9, fullName: 'Quản ca 01' }]} busy={false} onSubmit={onSubmit} onClose={() => {}} />,
      )
    })
    const { pin, form } = fill()

    act(() => form.requestSubmit())
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ quantity: 3, reason: 'Lỗi chất lượng', supervisorId: 9, pin: '2468', version: 4 })
    expect(pin.value).toBe('')

    // Đổi số lượng rồi gửi lại mà không nhập PIN: trình duyệt chặn vì ô PIN bắt buộc.
    host.querySelector<HTMLInputElement>('input[name="quantity"]')!.value = '2'
    expect(form.checkValidity()).toBe(false)
    act(() => form.requestSubmit())
    expect(onSubmit).toHaveBeenCalledTimes(1)

    pin.value = '2468'
    act(() => form.requestSubmit())
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(onSubmit.mock.calls[1][0]).toMatchObject({ quantity: 2, pin: '2468' })
  })

  it('hủy món (không miễn tiền) không có ô PIN', () => {
    act(() => {
      root.render(
        <CancelItemForm line={{ ...line, status: 'READY', qtyServed: 0 }} waive={false} supervisors={[]} busy={false} onSubmit={() => {}} onClose={() => {}} />,
      )
    })
    expect(host.querySelector('input[name="pin"]')).toBeNull()
  })
})
