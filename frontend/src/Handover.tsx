import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api, type User } from './api'
import { signal } from './ready-alert'
import { useRealtimeEvent } from './realtime'

// Khi mất WebSocket, vẫn đồng bộ được kết quả duyệt trên các máy đang ở màn ca.
function useShiftRefresh(load: () => Promise<void>, active = true) {
  const refresh = useCallback(() => { if (active) void load() }, [active, load])
  useRealtimeEvent('shift.changed', refresh)
  useRealtimeEvent('reconnected', refresh)
  useEffect(() => {
    if (!active) return
    refresh()
    const timer = window.setInterval(refresh, 15000)
    return () => window.clearInterval(timer)
  }, [active, refresh])
}

// UC-F02 Bàn giao, kết thúc ca (NV17). API: backend/src/shift/shift.controller.ts.
interface Snapshot {
  sessions: { id: number; tables: string[]; lines: { orderLineId: number; item: string; qty: number; status: string }[]; pendingCancelRequests: number }[]
  unpaidInvoices: { id: number; code: string }[]
  pendingExcess: { paymentId: number; amount: number }[]
}
interface Person { id: number; fullName: string }
interface Handover {
  id: number
  note: string | null
  snapshot: Snapshot
  confirmedAt: string | null
  fromShift: { staff: Person }
  intendedReceiver: Person | null
  addenda: { content: string; author: { fullName: string } }[]
}

const lineStatus: Record<string, string> = { SENT: 'chờ làm', IN_PROGRESS: 'đang làm', READY: 'sẵn sàng chưa mang ra' }

function SnapshotView({ s }: { s: Snapshot }) {
  if (!s.sessions.length && !s.unpaidInvoices.length && !s.pendingExcess.length) return <p>Không còn việc dở.</p>
  return (
    <ul>
      {s.sessions.map((x) => (
        <li key={x.id}>
          Bàn {x.tables.join(', ')}
          {x.lines.map((l) => <div key={`${l.orderLineId}-${l.status}`}>{l.qty} × {l.item}: {lineStatus[l.status] ?? l.status}</div>)}
          {x.pendingCancelRequests > 0 && <div>{x.pendingCancelRequests} yêu cầu đổi/hủy chưa xử lý</div>}
        </li>
      ))}
      {s.unpaidInvoices.map((i) => <li key={`i${i.id}`}>Hóa đơn {i.code} chưa trả xong</li>)}
      {s.pendingExcess.map((p) => <li key={`p${p.paymentId}`}>Chuyển khoản dư {p.amount.toLocaleString('vi-VN')}đ chờ hoàn</li>)}
    </ul>
  )
}

// Phiếu thuộc trạm, không nằm trong các phiên do cá nhân phụ trách (BR-F03).
function StationWork({ station }: { station: 'KITCHEN' | 'BAR' }) {
  const [lines, setLines] = useState<{ lineId: number; menuItemName: string; remainingToPrepare: number; tableCodes: string[] }[]>([])
  const [error, setError] = useState('')
  const load = useCallback(() => api<typeof lines>(`/stations/${station}/tickets`)
    .then((rows) => { setLines(rows); setError('') })
    .catch((e: Error) => setError(e.message)), [station])
  useEffect(() => { void load() }, [load])
  useRealtimeEvent('order.sent', useCallback(() => { signal(); void load() }, [load])) // màn này che màn phiếu nên tự báo chuông (NV21)
  useRealtimeEvent('line.status_changed', load)
  useRealtimeEvent('ticket.table_changed', load)
  useRealtimeEvent('reconnected', load)
  const pending = lines.filter((line) => line.remainingToPrepare > 0)
  if (error) return <p role="alert">{error}</p>
  if (!pending.length) return <p>Kết thúc ca không đóng các phiếu của trạm.</p>
  return (
    <div>
      <p role="status">Còn {pending.length} dòng món chưa làm xong. Báo cho ca sau trước khi rời trạm.</p>
      <ul>{pending.map((line) => <li key={line.lineId}>{line.tableCodes.join(', ')} · {line.remainingToPrepare} × {line.menuItemName}</li>)}</ul>
    </div>
  )
}

// Bước 1–11: xem biên bản, chọn người nhận (BR-F04), gửi bàn giao.
export function EndShift({ role, onDone, onCancel }: { role: User['role']; onDone: (shiftId: number) => void; onCancel: () => void }) {
  const [preview, setPreview] = useState<{ snapshot: Snapshot; previewHash: string; needsReceiver: boolean } | null>(null)
  const [receivers, setReceivers] = useState<(Person & { role: string })[]>([])
  const [receiverId, setReceiverId] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => api<typeof preview>('/shifts/current/handover-preview').then(setPreview).catch((e) => setError(e.message)), [])
  useEffect(() => {
    load()
    api<typeof receivers>('/shifts/receivers').then(setReceivers).catch(() => {})
  }, [load])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!preview) return
    setBusy(true)
    setError('')
    try {
      const body = { expectedPreviewHash: preview.previewHash, intendedReceiverId: receiverId ? Number(receiverId) : undefined, note: note || undefined }
      const r = await api<{ shiftId: number }>('/shifts/current/handover', { method: 'POST', body: JSON.stringify(body) })
      onDone(r.shiftId)
    } catch (err) {
      setError((err as Error).message)
      load() // 409: việc dở vừa đổi, tải lại biên bản
    } finally {
      setBusy(false)
    }
  }

  if (!preview) return <div className="card">{error ? <p className="error" role="alert">{error}</p> : 'Đang lập biên bản…'}</div>
  return (
    <form className="card" onSubmit={submit}>
      <h1>Bàn giao, kết thúc ca</h1>
      {(role === 'BEP' || role === 'QUAY_BIA') && <StationWork station={role === 'BEP' ? 'KITCHEN' : 'BAR'} />}
      {(preview.needsReceiver || (role !== 'BEP' && role !== 'QUAY_BIA')) && <SnapshotView s={preview.snapshot} />}
      {preview.needsReceiver && (
        <label>
          Người nhận bàn giao
          <select required value={receiverId} onChange={(e) => setReceiverId(e.target.value)}>
            <option value="">Chọn người nhận</option>
            {receivers.map((r) => <option key={r.id} value={r.id}>{r.fullName}{r.role === 'QUAN_CA' ? ' (quản ca)' : ''}</option>)}
          </select>
        </label>
      )}
      <label>
        Ghi chú
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi bàn giao'}</button>
      <button type="button" className="secondary" onClick={onCancel}>Hủy</button>
    </form>
  )
}

// A8: biên bản chờ mình nhận; A4: quản ca nhận thay.
export function PendingHandovers({ user }: { user: User }) {
  const [list, setList] = useState<Handover[]>([])
  const [error, setError] = useState('')
  const load = useCallback(() => api<Handover[]>('/handovers/pending').then(setList).catch((e) => setError(e.message)), [])
  useShiftRefresh(load)

  async function confirm(h: Handover) {
    setError('')
    try {
      await api(`/handovers/${h.id}/confirm`, { method: 'POST', body: JSON.stringify({ takeOver: h.intendedReceiver?.id !== user.id }) })
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  if (!list.length && !error) return null
  return (
    <section>
      <h2>Bàn giao chờ nhận</h2>
      {list.map((h) => (
        <div key={h.id}>
          <p>Từ {h.fromShift.staff.fullName}{h.note && `: ${h.note}`}</p>
          <SnapshotView s={h.snapshot} />
          <button onClick={() => confirm(h)}>{h.intendedReceiver?.id === user.id ? 'Xác nhận đã nhận' : `Nhận thay ${h.intendedReceiver?.fullName ?? ''}`}</button>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

// Bước 17–20, A5: quản ca duyệt hoặc từ chối kết thúc ca.
export function ApproveShifts() {
  const [list, setList] = useState<{ id: number; staff: Person; handoverFrom: Handover | null; cashClosing: { countedCash: number; explanation: string | null } | null }[]>([])
  const [error, setError] = useState('')
  const load = useCallback(() => api<typeof list>('/shifts/handed-over').then(setList).catch((e) => setError(e.message)), [])
  useShiftRefresh(load)

  async function act(id: number, path: 'approve' | 'reject') {
    const reason = path === 'reject' ? prompt('Lý do từ chối') : null
    if (path === 'reject' && !reason) return
    setError('')
    try {
      await api(`/shifts/${id}/${path}`, { method: 'POST', body: JSON.stringify(reason ? { reason } : {}) })
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  if (!list.length && !error) return null
  return (
    <section>
      <h2>Ca chờ duyệt kết thúc</h2>
      {list.map((s) => (
        <div key={s.id}>
          <p>
            {s.staff.fullName}:{' '}
            {s.cashClosing ? 'chốt ca thu ngân' : !s.handoverFrom ? 'không còn việc dở' : s.handoverFrom.confirmedAt ? 'người nhận đã xác nhận' : `chờ ${s.handoverFrom.intendedReceiver?.fullName ?? ''} nhận`}
          </p>
          {s.cashClosing && <CashClosingDetail shiftId={s.id} counted={s.cashClosing.countedCash} explanation={s.cashClosing.explanation} />}
          {s.handoverFrom?.addenda.map((a, i) => <p key={i}>Bổ sung ({a.author.fullName}): {a.content}</p>)}
          <div className="row decisions">
            <button onClick={() => act(s.id, 'approve')}>Duyệt</button>
            <button className="secondary" onClick={() => act(s.id, 'reject')}>Từ chối</button>
          </div>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

interface Closure {
  status: 'OPEN' | 'HANDED_OVER' | 'CLOSED'
  reason: string | null
  handoverId: number | null
}

// UC-F02 A5, UC-F03 A5: sau khi từ chối, chỉ ca thu ngân mở lại để kiểm đếm.
export function ClosureStatus({ shiftId, onRecount }: { shiftId: number; onRecount: () => void }) {
  const [state, setState] = useState<Closure | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const version = useRef(0)
  const load = useCallback(() => {
    const request = ++version.current
    return api<Closure>(`/shifts/${shiftId}/closure`).then((next) => {
      if (request !== version.current) return
      setState(next)
      setError('')
    }).catch((e: Error) => { if (request === version.current) setError(e.message) })
  }, [shiftId])
  useShiftRefresh(load, state?.status !== 'CLOSED')

  async function supplement(e: FormEvent) {
    e.preventDefault()
    if (!state?.handoverId || saving) return
    setSaving(true)
    try {
      await api(`/handovers/${state.handoverId}/addenda`, { method: 'POST', body: JSON.stringify({ content: note.trim() }) })
      setSaved(true)
      setNote('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (state?.status === 'CLOSED') return <h1 role="status">Quản ca đã duyệt, ca đã đóng.</h1>
  return (
    <>
      <h1>{state?.reason ? 'Quản ca đã từ chối' : 'Đã gửi bàn giao'}</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {state?.reason && <p role="status">Lý do: {state.reason}</p>}
      {state?.status === 'OPEN' && <button onClick={onRecount}>Kiểm đếm và gửi lại</button>}
      {state?.status === 'HANDED_OVER' && (
        <>
          {state.reason && state.handoverId && (
            <form onSubmit={supplement}>
              <label>Bổ sung biên bản<textarea required maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <button disabled={saving || !note.trim()}>Gửi bổ sung</button>
              {saved && <p role="status">Đã gửi bổ sung cho quản ca.</p>}
            </form>
          )}
          {!state.reason && <p>Chờ quản ca duyệt kết thúc ca.</p>}
          <PinApproval shiftId={shiftId} onDecision={load} />
        </>
      )}
    </>
  )
}

// A6 / UC-G04: quản ca chọn tên, nhập PIN trên thiết bị nhân viên để duyệt hoặc từ chối kết thúc ca.
// Phiên đăng nhập không đổi sang quản ca; PIN chỉ dùng cho một lần duyệt.
function PinApproval({ shiftId, onDecision }: { shiftId: number; onDecision: () => void }) {
  const [supervisors, setSupervisors] = useState<Person[]>([])
  const [supervisorId, setSupervisorId] = useState('')
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api<Person[]>('/accounts/supervisors').then(setSupervisors).catch(() => {}) }, [])

  async function act(path: 'approve' | 'reject') {
    const reason = path === 'reject' ? prompt('Lý do từ chối') : null
    if (path === 'reject' && !reason) return
    setMsg('')
    setBusy(true)
    try {
      const supervisorPin = { supervisorId: Number(supervisorId), pin }
      await api(`/shifts/${shiftId}/${path}`, { method: 'POST', body: JSON.stringify({ supervisorPin, ...(reason ? { reason } : {}) }) })
      onDecision()
    } catch (err) {
      setMsg((err as Error).message)
    } finally {
      setBusy(false)
      setPin('')
    }
  }

  return (
    <form className="card-inner" onSubmit={(e) => { e.preventDefault(); act('approve') }}>
      <h2>Quản ca duyệt tại chỗ</h2>
      <select required aria-label="Quản ca" value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)}>
        <option value="">Chọn quản ca</option>
        {supervisors.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
      </select>
      <input required type="password" inputMode="numeric" autoComplete="off" pattern="\d{4,6}" placeholder="PIN" aria-label="PIN quản ca" value={pin} onChange={(e) => setPin(e.target.value)} />
      <div className="row decisions">
        <button disabled={busy}>Duyệt</button>
        <button type="button" className="secondary" disabled={busy || !supervisorId || !pin} onClick={() => act('reject')}>Từ chối</button>
      </div>
      {msg && <p role="status">{msg}</p>}
    </form>
  )
}

interface Ledger {
  itemAdjustments: { id: string; at: string; action: string; target: string | null; quantity: number | null; reason: string | null }[]
  byMethod: { CASH: number; BANK_TRANSFER: number; CARD: number }
  pendingTransfers: { paymentId: number; invoiceCode: string; amount: number }[]
  lateTransfers?: { paymentId: number; invoiceCode: string; amount: number; fromShiftId: number }[]
  excess: { paymentId: number; invoiceCode: string; amount: number; status: string; refundRef: string | null }[]
  discounts: { invoiceCode: string; amount: number; reason: string | null }[]
  diffThreshold: number
}
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`

// Báo cáo chốt ca (BR-F06, BR-F08).
function LedgerView({ l }: { l: Ledger }) {
  return (
    <ul>
      <li>Tiền mặt theo sổ: {vnd(l.byMethod.CASH)}</li>
      <li>Chuyển khoản: {vnd(l.byMethod.BANK_TRANSFER)}</li>
      <li>Thẻ: {vnd(l.byMethod.CARD)}</li>
      {l.pendingTransfers.map((p) => <li key={`t${p.paymentId}`}><strong>Chuyển khoản chờ xác nhận</strong>: {p.invoiceCode}, {vnd(p.amount)}</li>)}
      {/* BR-F09: chuyển khoản của ca khác xác nhận trong ca này, đã tính vào dòng Chuyển khoản ở trên */}
      {l.lateTransfers?.map((p) => <li key={`l${p.paymentId}`}><strong>Điều chỉnh</strong>: chuyển khoản {p.invoiceCode} của ca #{p.fromShiftId} xác nhận trong ca này, {vnd(p.amount)}</li>)}
      {l.excess.map((p) => <li key={`e${p.paymentId}`}>Chuyển khoản dư {vnd(p.amount)} ({p.invoiceCode}): {p.status === 'REFUNDED' ? `đã hoàn, mã ${p.refundRef ?? ''}` : 'chờ hoàn'}</li>)}
      {l.itemAdjustments?.map((a) => (
        <li key={`adjustment-${a.id}`}>
          {new Date(a.at).toLocaleTimeString('vi-VN')} · {a.action === 'ITEM_WAIVED' ? 'Miễn tiền' : 'Hủy món'}
          {' · Dòng món #'}{a.target?.split(':')[1] ?? '?'}
          {a.quantity !== null && ` × ${a.quantity}`}{a.reason && ` (${a.reason})`}
        </li>
      ))}
      {l.discounts.map((d) => <li key={d.invoiceCode}>Giảm giá {d.invoiceCode}: {vnd(d.amount)}{d.reason && ` (${d.reason})`}</li>)}
    </ul>
  )
}

// UC-F03 Chốt ca thu ngân, đối soát tiền (NV30).
export function CashClosing({ onDone, onCancel }: { onDone: (shiftId: number) => void; onCancel: () => void }) {
  const [ledger, setLedger] = useState<Ledger | null>(null)
  const [counted, setCounted] = useState('')
  const [explanation, setExplanation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api<Ledger>('/shifts/current/cash-closing-preview').then(setLedger).catch((e) => setError(e.message)) }, [])

  const difference = ledger && counted !== '' ? Number(counted) - ledger.byMethod.CASH : null
  const over = difference !== null && ledger !== null && Math.abs(difference) > ledger.diffThreshold

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await api<{ shiftId: number }>('/shifts/current/cash-closing', {
        method: 'POST',
        body: JSON.stringify({ countedCash: Number(counted), explanation: explanation || undefined }),
      })
      onDone(r.shiftId)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!ledger) return <div className="card">{error ? <p className="error" role="alert">{error}</p> : 'Đang tính sổ thu…'}</div>
  return (
    <form className="card" onSubmit={submit}>
      <h1>Chốt ca, đối soát tiền</h1>
      <LedgerView l={ledger} />
      {ledger.pendingTransfers.length > 0 && <p className="error">Còn chuyển khoản chờ xác nhận: xác nhận hoặc từ chối trước khi chốt nếu tiền đã về.</p>}
      <label>
        Tiền mặt thực đếm
        <input required type="number" min={0} step={1000} inputMode="numeric" value={counted} onChange={(e) => setCounted(e.target.value)} />
      </label>
      {difference !== null && <p>Chênh lệch: {vnd(difference)}{over && ` (vượt ${vnd(ledger.diffThreshold)}, phải giải trình)`}</p>}
      <label>
        Giải trình{over ? '' : ' (nếu có)'}
        <textarea required={over} rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi chốt ca'}</button>
      <button type="button" className="secondary" onClick={onCancel}>Hủy</button>
    </form>
  )
}

// Quản ca xem bản chốt ca khi duyệt (UC-F03 bước 7).
function CashClosingDetail({ shiftId, counted, explanation }: { shiftId: number; counted: number; explanation: string | null }) {
  const [l, setL] = useState<Ledger | null>(null)
  useEffect(() => { api<Ledger>(`/shifts/${shiftId}/cash-closing`).then(setL).catch(() => {}) }, [shiftId])
  if (!l) return null
  const diff = counted - l.byMethod.CASH
  return (
    <>
      <p>Thực đếm {vnd(counted)}, chênh lệch {vnd(diff)}{Math.abs(diff) > l.diffThreshold && ' (vượt ngưỡng cho phép)'}{explanation && `. Giải trình: ${explanation}`}</p>
      <LedgerView l={l} />
    </>
  )
}
