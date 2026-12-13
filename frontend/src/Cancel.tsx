import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'
import { LinkReplacement, MisservedForm } from './Replacement'

// UC-C02 Đổi, hủy món, xử lý sự cố món (NV10, NV11). Thiết kế: docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.2.
// API: backend/src/session/cancel-request.controller.ts. Backend kiểm lại mọi số lượng và quyền (BR-G01).

// BR-C06: khớp CANCEL_REASONS ở backend/src/session/cancel-request.schemas.ts.
const REASONS = ['Khách đổi ý', 'Hết món', 'Ghi nhầm', 'Lỗi chất lượng', 'Phục vụ nhầm', 'Khác']

/** Dòng món của GET /sessions/{id}/orders, chỉ lấy trường dùng ở đây. */
interface Line {
  id: number
  status: string
  qtyOrdered: number
  qtyServed: number
  qtyCancelled: number
  qtyReturned: number
  qtyWaived: number
  version: number
  replacesId: number | null
  saleUnit: { name: string; menuItem: { name: string } }
}

/** Khớp CancelRequestView ở backend/src/session/cancel-request.service.ts. */
interface CancelRequest {
  id: number
  orderLineId: number
  tables: string[]
  menuItemName: string
  saleUnitName: string
  quantity: number
  stoppableQty: number | null
  unprepared: number
  reason: string
  status: 'PENDING' | 'AWAITING_APPROVAL' | 'ACCEPTED' | 'REJECTED' | 'APPROVED' | 'DENIED'
  requestedBy: { id: number; fullName: string }
}

export interface Supervisor { id: number; fullName: string }

const statusLabel: Record<CancelRequest['status'], string> = {
  PENDING: 'Chờ bếp/quầy xác nhận',
  AWAITING_APPROVAL: 'Chờ quản ca duyệt',
  ACCEPTED: 'Đã hủy',
  REJECTED: 'Khách giữ món',
  APPROVED: 'Quản ca đã duyệt hủy',
  DENIED: 'Quản ca không duyệt',
}

const isOpen = (r: CancelRequest) => r.status === 'PENDING' || r.status === 'AWAITING_APPROVAL'

/** Số còn hủy được, còn miễn tiền được (khớp cancel-quantities.ts). */
const cancellable = (l: Line) =>
  ['SENT', 'IN_PROGRESS', 'READY'].includes(l.status) ? Math.max(0, l.qtyOrdered - l.qtyCancelled - l.qtyServed) : 0
const waivable = (l: Line) => Math.max(0, l.qtyServed - l.qtyReturned - l.qtyWaived)

const post = (path: string, body: unknown) => api(path, { method: 'POST', body: JSON.stringify(body) })

/** Ô chọn quản ca và nhập PIN (UC-G04): phiên đăng nhập không đổi, PIN dùng một lần. */
export function SupervisorFields({ supervisors }: { supervisors: Supervisor[] }) {
  return (
    <>
      <select name="supervisorId" required aria-label="Quản ca" defaultValue="">
        <option value="" disabled>Chọn quản ca</option>
        {supervisors.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
      </select>
      <input name="pin" type="password" inputMode="numeric" pattern="\d{4,6}" required aria-label="PIN quản ca" placeholder="PIN" autoComplete="off" />
    </>
  )
}

/** CancelItemForm: hủy phần chưa phục vụ, hoặc miễn tiền phần đã phục vụ (cần PIN quản ca). */
export function CancelItemForm({ line, waive, supervisors, busy, onSubmit, onClose, initialReason = '' }: {
  line: Line
  waive: boolean
  supervisors: Supervisor[]
  busy: boolean
  onSubmit: (body: Record<string, unknown>) => void
  onClose: () => void
  initialReason?: string
}) {
  const max = waive ? waivable(line) : cancellable(line)
  const [reason, setReason] = useState(initialReason)

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    // UC-G04: PIN dùng một lần. Xóa ngay khi đã lấy, kể cả khi gửi thất bại, để lần gửi sau phải nhập lại.
    const pin = e.currentTarget.elements.namedItem('pin')
    if (pin instanceof HTMLInputElement) pin.value = ''
    const note = String(f.get('note') ?? '').trim()
    onSubmit({
      quantity: Number(f.get('quantity')),
      reason,
      ...(note ? { note } : {}),
      version: line.version,
      ...(waive ? { supervisorId: Number(f.get('supervisorId')), pin: f.get('pin') } : {}),
    })
  }

  return (
    <form className="row" onSubmit={submit}>
      <label className="inline">
        Số lượng
        <input name="quantity" type="number" inputMode="numeric" min={1} max={max} step={1} defaultValue={max} required />
      </label>
      <select required aria-label="Lý do" value={reason} onChange={(e) => setReason(e.target.value)}>
        <option value="" disabled>Chọn lý do</option>
        {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
      <input name="note" maxLength={200} required={reason === 'Khác'} aria-label="Ghi chú" placeholder="Ghi chú" />
      {waive && <SupervisorFields supervisors={supervisors} />}
      <button disabled={busy}>{busy ? 'Đang gửi…' : waive ? 'Miễn tiền' : 'Gửi yêu cầu hủy'}</button>
      <button type="button" className="secondary" onClick={onClose}>Thôi</button>
    </form>
  )
}

/**
 * Khối hủy món của một phiên, đặt trong ServePanel. ServePanel đã đăng ký phòng session:{id}.
 * Bếp/quầy không dừng được → hỏi khách (A3); phần đã làm → quản ca duyệt bằng PIN (A4).
 * Đổi món = hủy dòng cũ, gọi món mới ở khối Gọi món rồi liên kết hai dòng (BR-C05).
 * soldOutLineId: mở sẵn form hủy với lý do "Hết món" cho dòng đó (A6, BR-C03).
 */
export function CancelPanel({ sessionId, onChanged, soldOutLineId }: {
  sessionId: number
  onChanged?: () => void
  soldOutLineId?: number
}) {
  const [lines, setLines] = useState<Line[]>([])
  const [requests, setRequests] = useState<CancelRequest[]>([])
  const [supervisors, setSupervisors] = useState<Supervisor[]>([])
  const [form, setForm] = useState<{ lineId: number; waive: boolean } | null>(
    soldOutLineId ? { lineId: soldOutLineId, waive: false } : null,
  )
  const [moving, setMoving] = useState<number | null>(null) // dòng đang chuyển sang bàn nhận nhầm
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    try {
      const [o, r] = await Promise.all([
        api<{ orders: { lines: Line[] }[] }>(`/sessions/${sessionId}/orders`),
        api<CancelRequest[]>(`/sessions/${sessionId}/cancel-requests`),
      ])
      setLines(o.orders.flatMap((x) => x.lines))
      setRequests(r)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [sessionId])

  useEffect(() => { void load() }, [load])
  useEffect(() => { api<Supervisor[]>('/accounts/supervisors').then(setSupervisors).catch((e: Error) => setError(`Không tải được danh sách quản ca: ${e.message}`)) }, [])
  const reload = useCallback(() => { void load() }, [load])
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('line.ready', reload)
  useRealtimeEvent('line.served', reload)
  useRealtimeEvent('line.waived', reload)
  useRealtimeEvent('line.linked', reload)
  useRealtimeEvent('reconnected', reload)

  async function send(path: string, body: unknown, done: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await post(path, body)
      setForm(null)
      setMoving(null)
      setNotice(done)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      await load()
      onChanged?.()
    }
  }

  // Hai nút type="button": nhấn Enter trong ô PIN không tự duyệt hủy.
  function approve(form: HTMLFormElement, r: CancelRequest, approved: boolean) {
    if (!form.reportValidity()) return
    const f = new FormData(form)
    form.reset()
    void send(
      `/cancel-requests/${r.id}/approval`,
      { supervisorId: Number(f.get('supervisorId')), pin: f.get('pin'), approved },
      approved ? 'Quản ca đã duyệt hủy' : 'Quản ca không duyệt, món vẫn tính tiền',
    )
  }

  const name = (l: Line) => `${l.saleUnit.menuItem.name} (${l.saleUnit.name})`
  const shown = lines.filter((l) => cancellable(l) > 0 || waivable(l) > 0)

  return (
    <section aria-label="Hủy món">
      <h3>Hủy món, miễn tiền</h3>
      {shown.length === 0 && <p className="muted">Không còn món hủy hoặc miễn tiền được.</p>}
      {shown.map((l) => {
        const pending = requests.some((r) => r.orderLineId === l.id && isOpen(r))
        return (
          <div key={l.id} className="return-line">
            <div>
              <strong>{name(l)}</strong>
              <div className="muted">
                gọi {l.qtyOrdered} · đã phục vụ {l.qtyServed} · đã hủy {l.qtyCancelled} · miễn {l.qtyWaived}
                {l.replacesId !== null && ` · thay cho #${l.replacesId}`}
              </div>
            </div>
            <div className="row">
              {cancellable(l) > 0 && (
                <button type="button" className="secondary" disabled={pending} onClick={() => { setMoving(null); setForm({ lineId: l.id, waive: false }) }}>
                  {pending ? 'Đang chờ xử lý' : 'Hủy'}
                </button>
              )}
              {waivable(l) > 0 && (
                <>
                  <button type="button" className="secondary" onClick={() => { setMoving(null); setForm({ lineId: l.id, waive: true }) }}>Miễn tiền</button>
                  <button type="button" className="secondary" onClick={() => { setForm(null); setMoving(l.id) }}>Bàn nhầm đã dùng</button>
                </>
              )}
            </div>
            {form?.lineId === l.id && (
              <CancelItemForm
                key={`${l.id}:${l.version}:${form.waive}`}
                line={l}
                waive={form.waive}
                supervisors={supervisors}
                busy={busy}
                initialReason={l.id === soldOutLineId && !form.waive ? 'Hết món' : ''}
                onClose={() => setForm(null)}
                onSubmit={(body) => void send(
                  `/order-lines/${l.id}/${form.waive ? 'waive' : 'cancel-requests'}`,
                  body,
                  form.waive ? 'Đã miễn tiền' : 'Đã gửi yêu cầu hủy',
                )}
              />
            )}
            {moving === l.id && waivable(l) > 0 && (
              <MisservedForm
                key={`${l.id}:${l.version}`}
                sessionId={sessionId}
                max={waivable(l)}
                version={l.version}
                busy={busy}
                onClose={() => setMoving(null)}
                onSubmit={(body) => void send(`/order-lines/${l.id}/misserved-transfer`, body, 'Đã chuyển sang bàn nhận nhầm')}
              />
            )}
          </div>
        )
      })}

      <LinkReplacement
        lines={lines}
        busy={busy}
        onLink={(newLineId, replacesId) => void send(`/order-lines/${newLineId}/replaces`, { replacesId }, 'Đã liên kết món thay')}
      />

      {requests.length > 0 && <h3>Yêu cầu hủy</h3>}
      {requests.map((r) => {
        const askCustomer = r.status === 'PENDING' && r.stoppableQty !== null
        return (
          <div key={r.id} className="return-line">
            <div>
              <strong>{r.quantity} × {r.menuItemName}</strong> ({r.saleUnitName})
              <div className="muted">{r.reason} · {askCustomer ? 'Chờ hỏi khách' : statusLabel[r.status]}</div>
              {askCustomer && (
                <div>
                  Bếp/quầy chỉ dừng được {r.stoppableQty}. Còn {r.quantity - (r.stoppableQty ?? 0)} phần đã làm: hỏi khách.
                </div>
              )}
            </div>
            {askCustomer && (
              <div className="row">
                <button type="button" disabled={busy} onClick={() => void send(`/cancel-requests/${r.id}/decision`, { keep: true }, 'Khách giữ món')}>
                  Khách giữ món
                </button>
                <button type="button" className="secondary" disabled={busy} onClick={() => void send(`/cancel-requests/${r.id}/decision`, { keep: false }, 'Đã chuyển quản ca duyệt')}>
                  Khách vẫn hủy
                </button>
              </div>
            )}
            {r.status === 'AWAITING_APPROVAL' && (
              <form className="row" onSubmit={(e) => e.preventDefault()}>
                <SupervisorFields supervisors={supervisors} />
                <button type="button" disabled={busy} onClick={(e) => approve(e.currentTarget.form!, r, true)}>Duyệt hủy</button>
                <button type="button" className="secondary" disabled={busy} onClick={(e) => approve(e.currentTarget.form!, r, false)}>Không duyệt</button>
              </form>
            )}
          </div>
        )
      })}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/** Phiên của GET /checkout/sessions (màn thu ngân, PaymentPage của TV4). */
interface CheckoutSession { id: number; tables: string[] }

/**
 * Thu ngân gửi yêu cầu hủy (ServiceLinePolicy.cancel: phục vụ, thu ngân). Thu ngân không có quyền phục vụ món
 * nên không mở ServePanel; chọn phiên từ danh sách của màn thu ngân rồi mở CancelPanel.
 */
export function CashierCancel() {
  const [sessions, setSessions] = useState<CheckoutSession[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api<CheckoutSession[]>('/checkout/sessions')
      .then((r) => { setSessions(r); setError('') })
      .catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => { load() }, [load])
  useRealtimeRooms(selected ? [`session:${selected}`] : [])
  useRealtimeEvent('reconnected', load)

  return (
    <section aria-label="Hủy món tại quầy thu ngân">
      <h2>Hủy món, miễn tiền</h2>
      <div className="row">
        <select aria-label="Chọn bàn để hủy món" value={selected ?? ''} onFocus={load}
          onChange={(e) => setSelected(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Chọn bàn</option>
          {sessions.map((s) => <option key={s.id} value={s.id}>Bàn {s.tables.join(', ')}</option>)}
        </select>
      </div>
      {selected !== null && <CancelPanel key={selected} sessionId={selected} />}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/** PrepCancelScreen: bếp/quầy trả lời yêu cầu hủy của trạm mình (bước 4–5, A2, A3, A5). */
export function StationCancelPanel({ station }: { station: 'KITCHEN' | 'BAR' }) {
  const [rows, setRows] = useState<CancelRequest[] | null>(null)
  const [qty, setQty] = useState<Record<number, string>>({})
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(
    () => api<CancelRequest[]>(`/stations/${station}/cancel-requests`).then(setRows).catch((e: Error) => setError(e.message)),
    [station],
  )
  useEffect(() => { void load() }, [load])
  const reload = useCallback(() => { void load() }, [load])
  // Máy chủ tự đưa bếp, quầy bia vào phòng station:{trạm}.
  useRealtimeEvent('cancel.requested', reload)
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('reconnected', reload)

  // Chỉ dừng được phần chưa làm (backend kiểm lại: checkStoppable).
  const maxStop = (r: CancelRequest) => Math.min(r.quantity, r.unprepared)
  const stopOf = (r: CancelRequest) => qty[r.id] ?? String(maxStop(r))

  async function respond(r: CancelRequest, finished: boolean) {
    setError('')
    const raw = stopOf(r)
    const n = Number(raw)
    if (raw === '' || !Number.isInteger(n) || n < 0 || n > maxStop(r)) {
      setError(`Số dừng được phải từ 0 đến ${maxStop(r)}`)
      return
    }
    setBusyId(r.id)
    try {
      await post(`/cancel-requests/${r.id}/station-response`, { stoppableQty: n, finished })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
      await load()
    }
  }

  return (
    <section aria-label="Yêu cầu hủy món">
      <h2>Yêu cầu hủy món</h2>
      {rows === null && !error && <p>Đang tải…</p>}
      {rows?.length === 0 && <p>Không có yêu cầu hủy.</p>}
      {rows?.map((r) => (
        <div key={r.id} className="return-line">
          <div>
            <strong>Bàn {r.tables.join(', ') || '?'}</strong>: hủy {r.quantity} × {r.menuItemName} ({r.saleUnitName})
            <div className="muted">{r.reason} · {r.requestedBy.fullName} · chưa làm {r.unprepared}</div>
          </div>
          <div className="row">
            <label className="inline">
              Dừng được
              <input
                aria-label={`Số dừng được ${r.menuItemName}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={maxStop(r)}
                step={1}
                value={stopOf(r)}
                onChange={(e) => setQty({ ...qty, [r.id]: e.target.value })}
              />
            </label>
            <button type="button" disabled={busyId !== null} onClick={() => void respond(r, false)}>
              {busyId === r.id ? 'Đang ghi…' : 'Xác nhận'}
            </button>
            <button type="button" className="secondary" disabled={busyId !== null || Number(stopOf(r)) >= r.quantity} onClick={() => void respond(r, true)}>
              Phần còn lại đã làm xong
            </button>
          </div>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
