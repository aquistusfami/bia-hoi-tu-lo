import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { api, type User } from './api'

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
          {x.lines.map((l) => <div key={l.orderLineId}>{l.qty} × {l.item}: {lineStatus[l.status] ?? l.status}</div>)}
          {x.pendingCancelRequests > 0 && <div>{x.pendingCancelRequests} yêu cầu đổi/hủy chưa xử lý</div>}
        </li>
      ))}
      {s.unpaidInvoices.map((i) => <li key={`i${i.id}`}>Hóa đơn {i.code} chưa trả xong</li>)}
      {s.pendingExcess.map((p) => <li key={`p${p.paymentId}`}>Chuyển khoản dư {p.amount.toLocaleString('vi-VN')}đ chờ hoàn</li>)}
    </ul>
  )
}

// Bước 1–11: xem biên bản, chọn người nhận (BR-F04), gửi bàn giao.
export function EndShift({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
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
      await api('/shifts/current/handover', { method: 'POST', body: JSON.stringify(body) })
      onDone()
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
      <SnapshotView s={preview.snapshot} />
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
  useEffect(() => { load() }, [load])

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
  const [list, setList] = useState<{ id: number; staff: Person; handoverFrom: Handover | null }[]>([])
  const [error, setError] = useState('')
  const load = useCallback(() => api<typeof list>('/shifts/handed-over').then(setList).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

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
            {!s.handoverFrom ? 'không còn việc dở' : s.handoverFrom.confirmedAt ? 'người nhận đã xác nhận' : `chờ ${s.handoverFrom.intendedReceiver?.fullName ?? ''} nhận`}
          </p>
          {s.handoverFrom?.addenda.map((a, i) => <p key={i}>Bổ sung ({a.author.fullName}): {a.content}</p>)}
          <button onClick={() => act(s.id, 'approve')}>Duyệt</button>
          <button className="secondary" onClick={() => act(s.id, 'reject')}>Từ chối</button>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
