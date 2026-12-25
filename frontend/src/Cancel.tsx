import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'
import { LinkReplacement, MisservedForm } from './Replacement'
import { Stepper } from './Stepper'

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

const asksCustomer = (r: CancelRequest) => r.status === 'PENDING' && r.stoppableQty !== null
const needsAction = (r: CancelRequest) => asksCustomer(r) || r.status === 'AWAITING_APPROVAL'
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
  const [quantity, setQuantity] = useState(max)

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    // UC-G04: PIN dùng một lần. Xóa ngay khi đã lấy, kể cả khi gửi thất bại, để lần gửi sau phải nhập lại.
    const pin = e.currentTarget.elements.namedItem('pin')
    if (pin instanceof HTMLInputElement) pin.value = ''
    const note = String(f.get('note') ?? '').trim()
    onSubmit({
      quantity,
      reason,
      ...(note ? { note } : {}),
      version: line.version,
      ...(waive ? { supervisorId: Number(f.get('supervisorId')), pin: f.get('pin') } : {}),
    })
  }

  return (
    <form className="issue-form" onSubmit={submit}>
      <div className="row">
        <span>{waive ? 'Số phần miễn tiền' : 'Số phần hủy'}</span>
        {max > 1 ? <Stepper label="Số lượng" value={quantity} min={1} max={max} disabled={busy} onChange={setQuantity} /> : <strong>1</strong>}
      </div>
      <fieldset>
        <legend>Lý do</legend>
        {REASONS.map((r) => (
          <label key={r} className="choice">
            <input type="radio" name="reason" value={r} required checked={reason === r} onChange={() => setReason(r)} />
            {r}
          </label>
        ))}
      </fieldset>
      <input name="note" maxLength={200} required={reason === 'Khác'} aria-label="Ghi chú" placeholder={reason === 'Khác' ? 'Ghi rõ lý do' : 'Ghi chú (không bắt buộc)'} />
      {waive && <div className="row"><SupervisorFields supervisors={supervisors} /></div>}
      <div className="row">
        <button disabled={busy}>{busy ? 'Đang gửi…' : waive ? `Miễn tiền ${quantity} phần` : `Gửi yêu cầu hủy ${quantity} phần`}</button>
        <button type="button" className="secondary" onClick={onClose}>Thôi</button>
      </div>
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

  const load = useCallback(() => Promise.all([
    api<{ orders: { lines: Line[] }[] }>(`/sessions/${sessionId}/orders`),
    api<CancelRequest[]>(`/sessions/${sessionId}/cancel-requests`),
  ]).then(([o, r]) => {
    setLines(o.orders.flatMap((x) => x.lines))
    setRequests(r)
  }).catch((e: Error) => setError(e.message)), [sessionId])

  useEffect(() => { void load() }, [load])
  useEffect(() => { api<Supervisor[]>('/accounts/supervisors').then(setSupervisors).catch((e: Error) => setError(`Không tải được danh sách quản ca: ${e.message}`)) }, [])
  const reload = useCallback(() => { void load() }, [load])
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('line.ready', reload)
  useRealtimeEvent('line.ready_undone', reload)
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
  // Hỏi khách và chờ quản ca duyệt là việc của người đang cầm máy, đặt lên đầu; còn lại chỉ để theo dõi.
  const todo = requests.filter(needsAction)
  const others = requests.filter((r) => !needsAction(r))
  const requestRow = (r: CancelRequest) => {
    const askCustomer = asksCustomer(r)
    // BR-C04: chờ bếp/quầy trả lời phần chưa làm của cùng dòng rồi mới duyệt hủy phần đã làm (409 STATION_NOT_ANSWERED).
    const waitStation = r.status === 'AWAITING_APPROVAL' && requests.some((x) => x.orderLineId === r.orderLineId && x.status === 'PENDING' && x.stoppableQty === null)
    return (
      <div key={r.id} className={needsAction(r) ? 'return-line todo' : 'return-line'}>
        <div>
          <strong>{r.quantity} × {r.menuItemName}</strong> ({r.saleUnitName})
          <div className="muted">{r.reason} · {askCustomer ? 'Chờ hỏi khách' : statusLabel[r.status]}</div>
          {waitStation && <div>Chờ bếp/quầy trả lời phần chưa làm của món này rồi duyệt.</div>}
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
            <button type="button" disabled={busy || waitStation} onClick={(e) => approve(e.currentTarget.form!, r, true)}>Duyệt hủy {r.quantity - (r.stoppableQty ?? 0)} phần</button>
            <button type="button" className="secondary" disabled={busy} onClick={(e) => approve(e.currentTarget.form!, r, false)}>Không duyệt</button>
          </form>
        )}
      </div>
    )
  }
  const shown = lines.filter((l) => cancellable(l) > 0 || waivable(l) > 0)

  return (
    <section aria-label="Hủy món">
      <h3>Hủy món, miễn tiền</h3>
      {todo.length > 0 && <h4>Cần bạn xử lý</h4>}
      {todo.map(requestRow)}
      {todo.length > 0 && <h4>Món của bàn</h4>}
      {shown.length === 0 && <p className="muted">Không còn món hủy hoặc miễn tiền được.</p>}
      {shown.map((l) => {
        const pending = requests.some((r) => r.orderLineId === l.id && isOpen(r))
        return (
          <div key={l.id} className="return-line">
            <div>
              <strong>{name(l)}</strong>
              <div className="muted">
                gọi {l.qtyOrdered} · đã mang {l.qtyServed}
                {l.qtyCancelled > 0 && ` · đã hủy ${l.qtyCancelled}`}
                {l.qtyWaived > 0 && ` · miễn tiền ${l.qtyWaived}`}
                {l.replacesId !== null && ` · thay cho #${l.replacesId}`}
              </div>
            </div>
            <div className="row">
              {cancellable(l) > 0 && (
                <button type="button" className="secondary" disabled={pending} onClick={() => { setMoving(null); setForm({ lineId: l.id, waive: false }) }}>
                  {pending ? 'Đang chờ xử lý' : 'Hủy món'}
                </button>
              )}
              {waivable(l) > 0 && (
                <>
                  <button type="button" className="secondary" onClick={() => { setMoving(null); setForm({ lineId: l.id, waive: true }) }}>Miễn tiền</button>
                  <button type="button" className="secondary" onClick={() => { setForm(null); setMoving(l.id) }}>Bàn nhầm đã dùng</button>
                </>
              )}
            </div>
            {form?.lineId === l.id && (form.waive ? waivable(l) : cancellable(l)) > 0 && (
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

      {others.length > 0 && <h3>Yêu cầu hủy đã gửi</h3>}
      {others.map(requestRow)}
      {notice && <p className="notice stick" role="status">{notice}</p>}
      {error && <p className="error stick" role="alert">{error}</p>}
    </section>
  )
}

/** Phiên của GET /checkout/sessions (màn thu ngân, PaymentPage của TV4). */
interface CheckoutSession { id: number; tables: string[] }

/**
 * Thu ngân gửi yêu cầu hủy (ServiceLinePolicy.cancel: phục vụ, thu ngân). Thu ngân không có quyền phục vụ món
 * nên không mở ServePanel; chọn phiên từ danh sách của màn thu ngân rồi mở CancelPanel.
 */
export function CashierCancel({ sessions, onRefresh }: { sessions: CheckoutSession[]; onRefresh: () => void }) {
  const [selectedId, setSelected] = useState<number | null>(null)
  const selected = sessions.find((s) => s.id === selectedId)?.id ?? null
  useRealtimeRooms(selected ? [`session:${selected}`] : [])

  return (
    <details className="disclosure incidents" aria-label="Hủy món tại quầy thu ngân">
      <summary>Hủy món, miễn tiền</summary>
      <div className="row">
        <select aria-label="Chọn bàn để hủy món" value={selected ?? ''} onFocus={onRefresh}
          onChange={(e) => setSelected(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Chọn bàn</option>
          {sessions.map((s) => <option key={s.id} value={s.id}>Bàn {s.tables.join(', ')}</option>)}
        </select>
      </div>
      {selected !== null && <CancelPanel key={selected} sessionId={selected} />}
    </details>
  )
}

/** PrepCancelScreen: bếp/quầy trả lời yêu cầu hủy của trạm mình (bước 4–5, A2, A3, A5). */
export function StationCancelPanel({ station }: { station: 'KITCHEN' | 'BAR' }) {
  const [rows, setRows] = useState<CancelRequest[] | null>(null)
  const [qty, setQty] = useState<Record<number, number>>({})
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
  useRealtimeEvent('line.status_changed', reload) // máy khác báo xong thêm thì số dừng được giảm
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('reconnected', reload)

  // Chỉ dừng được phần chưa làm (backend kiểm lại: checkStoppable).
  const maxStop = (r: CancelRequest) => Math.min(r.quantity, r.unprepared)
  const stopOf = (r: CancelRequest) => Math.min(qty[r.id] ?? maxStop(r), maxStop(r))

  async function respond(r: CancelRequest, finished: boolean) {
    setError('')
    setBusyId(r.id)
    try {
      await post(`/cancel-requests/${r.id}/station-response`, { stoppableQty: stopOf(r), finished })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
      await load()
    }
  }

  if (!rows?.length && !error) return null
  return (
    <section className="station-cancel" aria-label="Yêu cầu hủy món">
      <h2 aria-live="polite">Yêu cầu hủy món ({rows?.length ?? 0})</h2>
      {rows?.map((r) => (
        <form key={r.id} className="return-line" onSubmit={(e) => { e.preventDefault(); void respond(r, false) }}>
          <div>
            <strong>Bàn {r.tables.join(', ') || '?'}</strong>: hủy {r.quantity} × {r.menuItemName} ({r.saleUnitName})
            <div className="muted">{r.reason} · {r.requestedBy.fullName} · chưa làm {r.unprepared}</div>
          </div>
          <div className="row">
            {maxStop(r) > 0 && (
              <Stepper label={`Số dừng được ${r.menuItemName}`} value={stopOf(r)} min={0} max={maxStop(r)} disabled={busyId !== null} onChange={(n) => setQty({ ...qty, [r.id]: n })} />
            )}
            <button disabled={busyId !== null}>
              {busyId === r.id ? 'Đang ghi…' : stopOf(r) > 0 ? `Dừng được ${stopOf(r)}` : 'Không dừng được'}
            </button>
            {stopOf(r) < r.quantity && (
              <button type="button" className="secondary" disabled={busyId !== null} onClick={(e) => { if (e.currentTarget.form!.reportValidity()) void respond(r, true) }}>
                Phần còn lại đã làm xong
              </button>
            )}
          </div>
        </form>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
