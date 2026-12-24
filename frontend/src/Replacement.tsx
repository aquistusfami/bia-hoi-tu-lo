import { type FormEvent, useEffect, useState } from 'react'
import { api } from './api'
import { Stepper } from './Stepper'

// UC-C02 bước 7, A7, A8: liên kết món thay (BR-C05) và chuyển phần mang nhầm sang bàn nhận nhầm (BR-C09).
// API: backend/src/session/line-replacement.controller.ts. Backend kiểm lại mọi điều kiện và quyền (BR-G01).

/** Trường của dòng món mà hai khối này cần (GET /sessions/{id}/orders). */
export interface ReplaceableLine {
  id: number
  status: string
  qtyOrdered: number
  qtyCancelled: number
  qtyWaived: number
  replacesId: number | null
  version: number
  saleUnit: { name: string; menuItem: { name: string } }
}

const lineLabel = (l: ReplaceableLine) => `${l.saleUnit.menuItem.name} (${l.saleUnit.name}) #${l.id}`

/** Dòng cũ thay được: đã hủy hoặc miễn tiền một phần (khớp line-replacement.service.ts). */
const isOld = (l: ReplaceableLine) => l.qtyCancelled + l.qtyWaived > 0

/** Liên kết dòng mới (gọi qua màn gọi món) với dòng cũ đã đổi hoặc làm lại (BR-C05). */
export function LinkReplacement({ lines, busy, onLink }: {
  lines: ReplaceableLine[]
  busy: boolean
  onLink: (newLineId: number, replacesId: number) => void
}) {
  const [oldId, setOldId] = useState('')
  const [newId, setNewId] = useState('')
  // Dòng mới: chưa liên kết, chưa hủy hết, gọi sau dòng cũ.
  const free = lines.filter((l) => l.replacesId === null && l.status !== 'CANCELLED')
  const olds = lines.filter((o) => isOld(o) && free.some((n) => n.id > o.id))
  if (olds.length === 0) return null
  const news = free.filter((n) => oldId !== '' && n.id > Number(oldId))

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    onLink(Number(newId), Number(oldId))
    setOldId('')
    setNewId('')
  }

  return (
    <>
      <h3>Liên kết món thay (đổi món, làm lại)</h3>
      <form className="row" onSubmit={submit}>
        <select required aria-label="Món cũ" value={oldId} onChange={(e) => { setOldId(e.target.value); setNewId('') }}>
          <option value="" disabled>Món cũ (đã hủy, miễn)</option>
          {olds.map((l) => <option key={l.id} value={l.id}>{lineLabel(l)}</option>)}
        </select>
        <select required aria-label="Món mới" value={newId} onChange={(e) => setNewId(e.target.value)}>
          <option value="" disabled>Món gọi thay</option>
          {news.map((l) => <option key={l.id} value={l.id}>{lineLabel(l)}</option>)}
        </select>
        <button disabled={busy}>Liên kết</button>
      </form>
    </>
  )
}

/** Phiên của GET /checkout/sessions: phục vụ, thu ngân, quản ca đều đọc được. */
interface TargetSession { id: number; tables: string[] }

/** Bàn nhận nhầm đã dùng và đồng ý trả: chuyển phần đó sang bàn kia để tính tiền (BR-C09). */
export function MisservedForm({ sessionId, max, version, busy, onSubmit, onClose }: {
  sessionId: number
  max: number
  version: number
  busy: boolean
  onSubmit: (body: { targetSessionId: number; quantity: number; version: number; note?: string }) => void
  onClose: () => void
}) {
  const [sessions, setSessions] = useState<TargetSession[] | null>(null)
  const [quantity, setQuantity] = useState(max)
  const [error, setError] = useState('')

  useEffect(() => {
    api<TargetSession[]>('/checkout/sessions')
      .then((r) => setSessions(r.filter((s) => s.id !== sessionId)))
      .catch((e: Error) => setError(e.message))
  }, [sessionId])

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const note = String(f.get('note') ?? '').trim()
    onSubmit({
      targetSessionId: Number(f.get('target')),
      quantity,
      version,
      ...(note ? { note } : {}),
    })
  }

  return (
    <form className="issue-form" onSubmit={submit}>
      <select name="target" required aria-label="Bàn nhận nhầm" defaultValue="">
        <option value="" disabled>Chọn bàn nhận nhầm</option>
        {sessions?.map((s) => <option key={s.id} value={s.id}>Bàn {s.tables.join(', ')}</option>)}
      </select>
      <div className="row">
        <span>Số phần bàn đó đã dùng</span>
        {max > 1 ? <Stepper label="Số lượng" value={quantity} min={1} max={max} disabled={busy} onChange={setQuantity} /> : <strong>1</strong>}
      </div>
      <input name="note" maxLength={200} aria-label="Ghi chú chuyển bàn" placeholder="Ghi chú (không bắt buộc)" />
      <div className="row">
        <button disabled={busy}>Chuyển {quantity} phần, tính cho bàn đó</button>
        <button type="button" className="secondary" onClick={onClose}>Thôi</button>
      </div>
      {sessions?.length === 0 && <span className="muted">Không có bàn khác đang mở.</span>}
      {error && <span className="error" role="alert">{error}</span>}
    </form>
  )
}
