import { useState } from 'react'
import { api, ApiError } from './api'
import type { SplitInvoice, SplitLine } from './split-bill'

// UC-E03 Tách hóa đơn theo món (BR-E07), A4 gộp lại. API: POST /sessions/{id}/invoices/split, /invoices/merge.
// Backend kiểm lại mọi điều kiện; màn hình chỉ giúp gán và xem trước số tiền.

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`
const MAX_PARTS = 10

/** Gộp dòng cùng dòng món của các hóa đơn Mở thành phần tách được. */
function poolOf(invoices: SplitInvoice[]): SplitLine[] {
  const m = new Map<number, SplitLine>()
  for (const inv of invoices)
    for (const l of inv.lines) {
      const cur = m.get(l.orderLineId)
      m.set(l.orderLineId, cur ? { ...cur, quantity: cur.quantity + l.quantity, amount: cur.amount + l.amount } : { ...l })
    }
  return [...m.values()]
}

// Thành tiền phần q của dòng: cả dòng thì đúng thành tiền đã tính (két đã trừ chai trả), một phần thì q × đơn giá.
const portion = (l: SplitLine, q: number) => (q >= l.quantity ? l.amount : Math.min(l.amount, q * l.unitPrice))

export function SplitEditor<T extends SplitInvoice>({ sessionId, invoices, onDone, onCancel }: {
  sessionId: number
  invoices: T[] // hóa đơn Mở đang xem, từ splittable()
  onDone: (invoices: T[]) => void
  onCancel: () => void
}) {
  const pool = poolOf(invoices)
  const [n, setN] = useState(2)
  // qty[k][orderLineId] cho hóa đơn thứ k ≥ 1 (k = 0 nhận phần còn lại, BR-E07)
  const [qty, setQty] = useState<Record<number, Record<number, string>>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const get = (k: number, id: number) => {
    const v = Number(qty[k]?.[id] ?? '')
    return Number.isInteger(v) && v > 0 ? v : 0
  }
  const assignedElsewhere = (id: number) => Array.from({ length: n - 1 }, (_, i) => get(i + 1, id)).reduce((a, b) => a + b, 0)
  const rest = (l: SplitLine) => l.quantity - assignedElsewhere(l.orderLineId)
  const totals = Array.from({ length: n }, (_, k) =>
    k === 0
      ? pool.reduce((s, l) => s + (rest(l) > 0 ? portion(l, rest(l)) : 0), 0)
      : pool.reduce((s, l) => s + (get(k, l.orderLineId) ? portion(l, get(k, l.orderLineId)) : 0), 0),
  )
  const over = pool.filter((l) => rest(l) < 0)
  const empty = totals.findIndex((t) => t <= 0)

  async function submit() {
    setBusy(true)
    setError('')
    try {
      const parts = Array.from({ length: n }, (_, k) =>
        k === 0 ? [] : pool.filter((l) => get(k, l.orderLineId) > 0).map((l) => ({ orderLineId: l.orderLineId, quantity: get(k, l.orderLineId) })),
      )
      const r = await api<{ invoices: T[] }>(`/sessions/${sessionId}/invoices/split`, {
        method: 'POST',
        body: JSON.stringify({ invoices: invoices.map(({ id, version }) => ({ id, version })), parts }),
      })
      onDone(r.invoices)
    } catch (err) {
      setError((err as Error).message)
      // BR-E12, BR-E05: hóa đơn hoặc món vừa đổi thì về danh sách hóa đơn để tải số mới.
      if (err instanceof ApiError && err.status === 409) onCancel()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="invoice card-inner" aria-label="Tách hóa đơn">
      <h3>Tách hóa đơn theo món</h3>
      <label className="row">
        Số hóa đơn
        <input type="number" min={2} max={MAX_PARTS} value={n} onChange={(e) => setN(Math.min(MAX_PARTS, Math.max(2, Number(e.target.value) || 2)))} />
      </label>
      <p className="muted">Nhập số lượng cho hóa đơn 2 trở đi; phần chưa gán nằm ở hóa đơn 1. Két có trả chai phải để nguyên cả dòng.</p>
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Món</th>
              <th className="num">SL</th>
              <th className="num">HĐ 1</th>
              {Array.from({ length: n - 1 }, (_, i) => <th key={i} className="num">HĐ {i + 2}</th>)}
            </tr>
          </thead>
          <tbody>
            {pool.map((l) => (
              <tr key={l.orderLineId}>
                <td>{l.name}</td>
                <td className="num">{l.quantity}</td>
                <td className="num">{rest(l)}</td>
                {Array.from({ length: n - 1 }, (_, i) => (
                  <td key={i} className="num">
                    <input
                      aria-label={`${l.name} cho hóa đơn ${i + 2}`}
                      type="number" inputMode="numeric" min={0} max={l.quantity} step={1} placeholder="0" style={{ width: '4.5em' }}
                      value={qty[i + 1]?.[l.orderLineId] ?? ''}
                      onChange={(e) => setQty({ ...qty, [i + 1]: { ...qty[i + 1], [l.orderLineId]: e.target.value } })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Phải trả</th>
              <td className="num">{vnd(pool.reduce((s, l) => s + l.amount, 0))}</td>
              {totals.map((t, k) => <td key={k} className="num">{vnd(t)}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
      {over.length > 0 && <p className="error">Gán quá số lượng: {over.map((l) => l.name).join(', ')}</p>}
      {over.length === 0 && empty >= 0 && <p className="error">Hóa đơn {empty + 1} chưa có món.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button disabled={busy || over.length > 0 || empty >= 0} onClick={submit}>{busy ? 'Đang tách…' : `Tách thành ${n} hóa đơn`}</button>
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Hủy</button>
      </div>
    </div>
  )
}
