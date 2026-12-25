import { allTables, matchesTable } from './table-filter'
import { TableFilter } from './TableFilter'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

// UC-A01–A03 đặt bàn, UC-A04 nhận khách đã đặt. API: backend/src/reservation, backend/src/session/session-lifecycle.controller.ts.
type Status = 'BOOKED' | 'CHECKED_IN' | 'CANCELLED' | 'NO_SHOW'
interface Reservation {
  id: number
  customerName: string
  phone: string
  guestCount: number
  arrivalTime: string
  note: string | null
  status: Status
  extendedUntil: string | null
  overdue: boolean
  canExtend: boolean
  tables: { id: number; code: string; capacity: number }[]
  sessionId: number | null
}
interface AvailableTable { id: number; code: string; capacity: number; areaName: string }

const statusText: Record<Status, string> = {
  BOOKED: 'Đang chờ khách',
  CHECKED_IN: 'Đã nhận khách',
  CANCELLED: 'Đã hủy',
  NO_SHOW: 'Không đến',
}
// BR-G05: lý do hủy chọn từ danh sách; "Khác" thì phải nhập ghi chú.
const cancelReasons = {
  CUSTOMER_CHANGED_MIND: 'Khách đổi ý',
  PARTY_GREW: 'Khách đông thêm',
  TABLE_NOISY_OR_BROKEN: 'Bàn ồn hoặc hỏng',
  RECORDING_MISTAKE: 'Nhầm khi ghi',
  OTHER: 'Khác',
} as const
type CancelReason = keyof typeof cancelReasons

interface FormState {
  customerName: string
  phone: string
  guestCount: string
  arrival: string // datetime-local, giờ địa phương
  note: string
  tableIds: number[]
}

const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const dateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const timeText = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
const defaultArrival = () => toLocalInput(new Date(Date.now() + 60 * 60_000).toISOString())

const blankForm = (): FormState => ({
  customerName: '',
  phone: '',
  guestCount: '',
  arrival: defaultArrival(),
  note: '',
  tableIds: [],
})

export function Reservations() {
  const [date, setDate] = useState(() => dateInput(new Date()))
  const [q, setQ] = useState('')
  const [items, setItems] = useState<Reservation[]>([])
  const [form, setForm] = useState<FormState | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const [filter, setFilter] = useState(allTables)
  const availabilityRequest = useRef(0)
  const [available, setAvailable] = useState<AvailableTable[]>([])
  const [cancel, setCancel] = useState<{ id: number; reason: CancelReason; note: string } | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    const query = new URLSearchParams({ date })
    if (q.trim()) query.set('q', q.trim())
    return api<Reservation[]>(`/reservations?${query}`).then(setItems).catch((e: Error) => setError(e.message))
  }, [date, q])

  // BR-A07: tải lại mỗi 15 giây để lượt đặt vừa quá giờ hẹn hiện cảnh báo mà không phải tải lại trang.
  useEffect(() => {
    void load()
    const timer = setInterval(() => void load(), 15_000)
    return () => clearInterval(timer)
  }, [load])

  async function loadAvailable(arrival: string, excludeId: number | null) {
    const request = ++availabilityRequest.current
    setAvailable([])
    if (!arrival) return
    try {
      const exclude = excludeId ? `&excludeId=${excludeId}` : ''
      const rows = await api<AvailableTable[]>(`/reservations/available?arrivalTime=${encodeURIComponent(new Date(arrival).toISOString())}${exclude}`)
      if (request === availabilityRequest.current) setAvailable(rows)
    } catch (e) {
      if (request !== availabilityRequest.current) return
      setError((e as Error).message)
    }
  }

  async function openForm(current?: Reservation) {
    setFilter(allTables)
    setNotice('')
    setError('')
    if (!current) {
      const next = { ...blankForm(), arrival: date === dateInput(new Date()) ? defaultArrival() : `${date}T19:00` }
      setEditing(null)
      setForm(next)
      await loadAvailable(next.arrival, null)
      return
    }
    setEditing(current.id)
    setForm({
      customerName: current.customerName,
      phone: current.phone,
      guestCount: String(current.guestCount),
      arrival: toLocalInput(current.arrivalTime),
      note: current.note ?? '',
      tableIds: current.tables.map((t) => t.id),
    })
    await loadAvailable(current.arrivalTime, current.id)
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setError('')
    try {
      const body = {
        customerName: form.customerName,
        phone: form.phone,
        guestCount: Number(form.guestCount),
        arrivalTime: new Date(form.arrival).toISOString(),
        note: form.note,
        tableIds: selected.map((t) => t.id),
      }
      await api(editing ? `/reservations/${editing}` : '/reservations', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      })
      setForm(null)
      setEditing(null)
      setNotice(editing ? 'Đã lưu thay đổi lượt đặt.' : 'Đã tạo lượt đặt.')
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function act(path: string, success: string, body?: unknown) {
    setBusy(true)
    setError('')
    try {
      await api(path, { method: 'POST', body: JSON.stringify(body ?? {}) })
      setNotice(success)
      setCancel(null)
      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function checkIn(r: Reservation) {
    await act('/sessions/from-reservation', `Đã mở phiên cho khách của ${r.customerName}.`, { reservationId: r.id })
  }

  const editingRow = editing ? items.find((r) => r.id === editing) : undefined
  const options: AvailableTable[] = [...available]
  for (const table of editingRow?.tables ?? []) {
    if (!options.some((t) => t.id === table.id)) {
      options.push({ ...table, areaName: 'Bàn đang giữ' })
    }
  }
  const visible = options.filter((t) => matchesTable(filter, t.areaName, t.code))
  const selected = form ? options.filter((t) => form.tableIds.includes(t.id)) : []
  const capacity = selected.reduce((sum, t) => sum + t.capacity, 0)
  const short = form ? Math.max(0, Number(form.guestCount || 0) - capacity) : 0

  return (
    <section>
      <h2>Đặt bàn</h2>
      <div className="row">
        <label>
          Ngày
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          Tìm khách
          <input value={q} placeholder="Tên hoặc số điện thoại" onChange={(e) => setQ(e.target.value)} />
        </label>
        <button onClick={() => void openForm()}>Tạo lượt đặt</button>
      </div>

      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="reservation-scroll admin-list">
        <table>
          <thead>
            <tr>
              <th>Giờ</th>
              <th>Khách</th>
              <th>Bàn</th>
              <th>Trạng thái</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td>{timeText(r.arrivalTime)}</td>
                <td>
                  {r.customerName} · {r.phone || '—'} · {r.guestCount} khách
                  {r.note && <div className="muted">{r.note}</div>}
                </td>
                <td><span className="mobile-label">Bàn </span>{r.tables.map((t) => t.code).join(', ')}</td>
                <td>
                  {statusText[r.status]}
                  {r.overdue && r.status === 'BOOKED' && <div className="error">Quá giờ hẹn</div>}
                </td>
                <td>
                  {r.status === 'BOOKED' && (
                    <div className="row">
                      <button className="secondary" disabled={busy} onClick={() => void openForm(r)}>Sửa</button>
                      <button className="ok" disabled={busy} onClick={() => void checkIn(r)}>Nhận khách</button>
                      {r.overdue && r.canExtend && (
                        <button className="secondary" disabled={busy} onClick={() => void act(`/reservations/${r.id}/extend`, 'Đã gia hạn giữ bàn.')}>
                          Gia hạn
                        </button>
                      )}
                      {r.overdue && (
                        <button className="secondary" disabled={busy} onClick={() => void act(`/reservations/${r.id}/no-show`, 'Đã ghi nhận khách không đến.')}>
                          Không đến
                        </button>
                      )}
                      <button className="secondary" disabled={busy} onClick={() => setCancel({ id: r.id, reason: 'CUSTOMER_CHANGED_MIND', note: '' })}>
                        Hủy
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={5} className="muted">Không có lượt đặt trong ngày.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {form && (
        <form className="card reservation-form" onSubmit={save}>
          <h3>{editing ? 'Sửa lượt đặt' : 'Lượt đặt mới'}</h3>
          <label>
            Tên khách
            <input value={form.customerName} required onChange={(e) => setForm({ ...form, customerName: e.target.value })} />
          </label>
          <label>
            Số điện thoại
            <input value={form.phone} required inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label>
            Số khách
            <input type="number" min={1} required value={form.guestCount} onChange={(e) => setForm({ ...form, guestCount: e.target.value })} />
          </label>
          <label>
            Giờ đến
            <input
              type="datetime-local"
              required
              value={form.arrival}
              onChange={(e) => {
                const arrival = e.target.value
                setForm({ ...form, arrival })
                setFilter(allTables)
                void loadAvailable(arrival, editing)
              }}
            />
          </label>
          <label>
            Ghi chú
            <textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          <fieldset>
            <legend>Bàn giữ ({capacity} chỗ{short > 0 ? `, thiếu ${short} chỗ` : ''})</legend>
            <TableFilter value={filter} onChange={setFilter} areas={[...new Set(options.map((t) => t.areaName))]} />
            {!!selected.length && <p className="chosen-tables">Đã chọn bàn {selected.map((t) => t.code).join(', ')}</p>}
            <div className="reservation-options">
              {visible.map((t) => (
                <label key={t.id} className="inline">
                  <input
                    type="checkbox"
                    checked={form.tableIds.includes(t.id)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        tableIds: e.target.checked ? [...form.tableIds, t.id] : form.tableIds.filter((id) => id !== t.id),
                      })
                    }
                  />
                  {' '}Bàn {t.code} · {t.capacity} chỗ · {t.areaName}
                </label>
              ))}
            </div>
            {!!options.length && !visible.length && <p role="status">Không có bàn khớp bộ lọc.</p>}
            {options.length === 0 && <p className="muted">Không còn bàn trống cho khung giờ này.</p>}
          </fieldset>
          {short > 0 && <p className="error" role="alert">Thiếu {short} chỗ, chọn thêm bàn.</p>}
          <div className="row">
            <button disabled={busy || short > 0 || selected.length === 0}>Lưu lượt đặt</button>
            <button type="button" className="secondary" onClick={() => { setForm(null); setEditing(null) }}>Bỏ qua</button>
          </div>
        </form>
      )}

      {cancel && (
        <div className="opener">
          <span className="opener-title">Hủy lượt đặt #{cancel.id}</span>
          <label>
            Lý do
            <select value={cancel.reason} onChange={(e) => setCancel({ ...cancel, reason: e.target.value as CancelReason })}>
              {Object.entries(cancelReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Ghi chú {cancel.reason === 'OTHER' ? '(bắt buộc)' : ''}
            <input value={cancel.note} onChange={(e) => setCancel({ ...cancel, note: e.target.value })} />
          </label>
          <button
            disabled={busy || (cancel.reason === 'OTHER' && !cancel.note.trim())}
            onClick={() => void act(`/reservations/${cancel.id}/cancel`, 'Đã hủy lượt đặt.', { reason: cancel.reason, note: cancel.note || undefined })}
          >
            Xác nhận hủy
          </button>
          <button className="secondary" onClick={() => setCancel(null)}>Giữ lại</button>
        </div>
      )}
    </section>
  )
}
