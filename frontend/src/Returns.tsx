import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { type Supervisor, SupervisorFields } from './Cancel'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'
import { Stepper } from './Stepper'

// Kiểm đồ và trả đồ chai/lon/két (UC-E01 bước 4–7, A2–A5; BR-C08, BR-E02, BR-E04).
// API: backend/src/session/return-request.controller.ts. Thiết kế: docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 6.

interface ReturnableLine {
  lineId: number
  menuItemName: string
  saleUnitName: string
  returnable: boolean // chai/lon/két nhập được số trả (P07); món khác chỉ đọc cho khách xác nhận
  byBottle: boolean // dòng két: nhập số chai (BR-E04)
  bottlesPerUnit: number | null
  qtyServed: number
  qtyWaived: number
  qtyReturned: number
  bottlesReturned: number
  maxReturn: number
  version: number
  lineVersion: number // của phiên: máy chủ từ chối nếu món đã đổi sau khi đọc cho khách
  pending: { id: number; quantity: number; requestedBy: string; createdAt: string } | null
}

interface PendingReturn {
  id: number
  sessionId: number
  tables: string[]
  lineId: number
  menuItemName: string
  saleUnitName: string
  byBottle: boolean
  quantity: number
  requestedBy: string
  createdAt: string
}

// Mã lỗi nghiệp vụ trong thân lỗi (ApiError.code); đọc mềm để không phụ thuộc lớp lỗi cụ thể.
const codeOf = (err: unknown) => (err as { code?: string }).code
const unitLabel = (byBottle: boolean, saleUnitName: string) => (byBottle ? 'chai' : saleUnitName)

/**
 * Kiểm đồ cho phục vụ, thu ngân (UC-E01 bước 4–5, A2, A3, A5). Gắn vào trang thanh toán:
 * `<ReturnEntryPanel sessionId={id} onChecked={() => setChecked(true)} />`, chỉ cho lập tạm tính khi đã kiểm đồ (BR-E02).
 * onEntering báo đang có số đồ trả nhập dở, trang cha không được đóng bảng này.
 * onChecked gọi khi: phiên không còn món phải trả tiền (A2), bấm "Đã kiểm đồ", hoặc mọi yêu cầu đã gửi được quầy bia xử lý.
 * Hai trường hợp sau ghi lại trên phiên để thu ngân ở quầy không phải kiểm lại.
 * needsApproval: thu ngân chỉ kiểm hộ khi quản ca duyệt bằng PIN, bình thường đợi phục vụ kiểm tại bàn.
 */
export function ReturnEntryPanel({ sessionId, needsApproval = false, onChecked, onEntering }: { sessionId: number; needsApproval?: boolean; onChecked: () => void; onEntering?: (entering: boolean) => void }) {
  const [lines, setLines] = useState<ReturnableLine[] | null>(null)
  const [qty, setQty] = useState<Record<number, number>>({})
  const [sent, setSent] = useState<Set<number> | null>(null) // các dòng đã đọc cho khách lúc gửi, rút yêu cầu trả
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // Trang cha thường truyền arrow mới mỗi lần render: giữ trong ref để không tải lại liên tục.
  const onCheckedRef = useRef(onChecked)
  useEffect(() => { onCheckedRef.current = onChecked }, [onChecked])

  const marking = useRef(false) // hai sự kiện realtime cùng tới thì chỉ ghi một lần
  const finish = useCallback(async (lineVersion: number, approval?: { supervisorId: number; pin: string }) => {
    if (marking.current) return
    marking.current = true
    setError('')
    try {
      await api(`/sessions/${sessionId}/items-checked`, { method: 'POST', body: JSON.stringify({ lineVersion, ...approval }) })
      onCheckedRef.current()
    } catch (e) {
      setError((e as Error).message)
      if (codeOf(e) === 'LINES_CHANGED') setLines(await api<ReturnableLine[]>(`/sessions/${sessionId}/returnable-lines`).catch(() => null))
    } finally {
      marking.current = false
    }
  }, [sessionId])

  const load = useCallback(
    () =>
      api<ReturnableLine[]>(`/sessions/${sessionId}/returnable-lines`)
        .then((r) => {
          setLines(r)
          const waiting = r.some((l) => l.pending)
          if (r.length === 0) onCheckedRef.current() // A2: không còn món phải trả tiền
          else if (sent && !waiting) {
            setNotice('Quầy bia đã xác nhận đồ trả.')
            // Món mới thêm trong lúc chờ quầy thì chưa đọc cho khách, không tự xác nhận.
            if (!needsApproval && r.every((l) => sent.has(l.lineId))) return finish(r[0].lineVersion)
          }
        })
        .catch((e: Error) => setError(e.message)),
    [sessionId, sent, finish, needsApproval],
  )

  useEffect(() => { load() }, [load])
  useRealtimeRooms([`session:${sessionId}`])
  const reload = useCallback(() => { load() }, [load])
  useRealtimeEvent('return.changed', reload)
  useRealtimeEvent('line.served', reload) // nhận món mang nhầm từ bàn khác
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('return.resolved', reload) // A4: quầy nhận ít hơn số ghi thì danh sách hiện số mới
  useRealtimeEvent('reconnected', reload)

  const [supervisors, setSupervisors] = useState<Supervisor[]>([])
  useEffect(() => {
    if (needsApproval) api<Supervisor[]>('/accounts/supervisors?onDuty=true').then(setSupervisors).catch((e: Error) => setError(`Không tải được danh sách quản ca: ${e.message}`))
  }, [needsApproval])
  function approve(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const pin = e.currentTarget.elements.namedItem('pin')
    if (pin instanceof HTMLInputElement) pin.value = '' // PIN dùng một lần, không giữ trên màn hình
    void finish(lines![0].lineVersion, { supervisorId: Number(f.get('supervisorId')), pin: String(f.get('pin')) })
  }

  const waiting = lines?.some((l) => l.pending) ?? false
  // A3: không vượt số còn trả được, kể cả khi danh sách vừa tải lại với số nhỏ hơn.
  const qtyOf = (l: ReturnableLine) => Math.min(qty[l.lineId] ?? 0, l.maxReturn)
  const picked = lines?.some((l) => !l.pending && qtyOf(l) > 0) ?? false
  useEffect(() => { onEntering?.(picked) }, [onEntering, picked])

  async function submit(e: { currentTarget: HTMLElement }) {
    if (!lines) return
    const blank = e.currentTarget.closest('section')!.querySelector<HTMLInputElement>('.return-line input:invalid')
    if (blank) return void blank.reportValidity() // ô số đang xóa trắng: không gửi số cũ
    setError('')
    setNotice('')
    const items = lines
      .filter((l) => !l.pending && qtyOf(l) > 0)
      .map((l) => ({ orderLineId: l.lineId, quantity: qtyOf(l), version: l.version }))
    if (!items.length) {
      setError('Chưa chọn số đồ trả. Không có đồ trả thì bấm "Đã kiểm đồ".')
      return
    }
    setBusy(true)
    try {
      await api(`/sessions/${sessionId}/return-requests`, { method: 'POST', body: JSON.stringify({ lines: items }) })
      setQty({})
      setSent(new Set(lines.map((l) => l.lineId)))
      setNotice('Đã gửi quầy bia, chờ xác nhận đồ trả.')
    } catch (err) {
      setError((err as Error).message)
      if (codeOf(err) === 'LINE_CHANGED' || codeOf(err) === 'RETURN_PENDING') await load()
    } finally {
      setBusy(false)
    }
  }

  async function withdraw(id: number) {
    setError('')
    setBusy(true)
    try {
      await api(`/return-requests/${id}/withdraw`, { method: 'POST' })
      setNotice('Đã rút yêu cầu trả, khách giữ lại đồ.')
      setSent(new Set(lines?.map((l) => l.lineId))) // rút hết thì coi như đã kiểm đồ (A5)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
      await load()
    }
  }

  return (
    <section aria-label="Kiểm đồ">
      <h2>Kiểm đồ với khách</h2>
      {lines === null && !error && <p>Đang tải…</p>}
      {lines?.length === 0 && <p>Không còn món phải trả tiền.</p>}
      {lines && lines.length > 0 && (
        <>
          {needsApproval
            ? <p className="notice" role="status">Phục vụ đang kiểm đồ với khách tại bàn. Phục vụ bấm “Đã kiểm đồ” thì màn này tự sang tạm tính.</p>
            : <p>Đọc từng món cho khách xác nhận. Khách trả lại chai, lon còn nguyên nắp thì nhập số trả; dòng két nhập theo số chai.</p>}
          {lines.map((l) => (
            <div key={l.lineId} className="return-line">
              <div>
                <strong>{l.menuItemName}</strong> ({l.saleUnitName})
                <div className="muted">
                  Đã phục vụ {l.qtyServed}
                  {l.byBottle && ` × ${l.bottlesPerUnit} chai`}
                  {l.qtyWaived > 0 && ` · miễn ${l.qtyWaived}`}
                  {l.qtyReturned > 0 && ` · đã trả ${l.qtyReturned}`}
                  {l.bottlesReturned > 0 && ` · đã trả ${l.bottlesReturned} chai`}
                </div>
                {l.pending && (
                  <div>Chờ quầy bia xác nhận {l.pending.quantity} {unitLabel(l.byBottle, l.saleUnitName)} ({l.pending.requestedBy})</div>
                )}
              </div>
              {l.pending ? (
                <button type="button" className="secondary" disabled={busy} onClick={() => withdraw(l.pending!.id)}>Rút yêu cầu</button>
              ) : l.returnable && l.maxReturn > 0 && (
                <div className="row">
                  <span>Trả</span>
                  <Stepper label={`Số trả ${l.menuItemName}`} value={qtyOf(l)} min={0} max={l.maxReturn} disabled={busy} onChange={(n) => setQty({ ...qty, [l.lineId]: n })} />
                  <span>/ {l.maxReturn} {unitLabel(l.byBottle, l.saleUnitName)}</span>
                </div>
              )}
            </div>
          ))}
          <div className="row">
            {lines.some((l) => l.returnable) && <button type="button" className={picked ? undefined : 'secondary'} disabled={busy || !picked} onClick={submit}>Gửi quầy xác nhận</button>}
            {!needsApproval && <button type="button" className={picked ? 'secondary' : undefined} disabled={busy || waiting || picked} onClick={() => void finish(lines[0].lineVersion)}>Đã kiểm đồ</button>}
          </div>
          {needsApproval && (
            <details className="disclosure">
              <summary>Kiểm hộ phục vụ (quản ca duyệt)</summary>
              <form className="row" onSubmit={approve}>
                {supervisors.length === 0 && <p>Chưa có quản ca trong ca.</p>}
                <SupervisorFields supervisors={supervisors} />
                <button disabled={busy || waiting || picked || !supervisors.length}>Đã kiểm đồ</button>
              </form>
            </details>
          )}
          {waiting && <p role="status">Chờ quầy bia xác nhận đồ trả, chưa lập tạm tính được.</p>}
        </>
      )}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/**
 * Xác nhận đồ trả trên màn quầy bia (UC-E01 bước 6–7, A4). Quầy bia, quản ca đã ở phòng station:BAR.
 * Nhận ít hơn số ghi thì sửa số trước khi xác nhận; nhận 0 là không nhận được món nào.
 */
export function ReturnConfirmPanel() {
  const [rows, setRows] = useState<PendingReturn[] | null>(null)
  const [qty, setQty] = useState<Record<number, number>>({})
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(
    () => api<PendingReturn[]>('/return-requests/pending').then(setRows).catch((e: Error) => setError(e.message)),
    [],
  )
  useEffect(() => { load() }, [load])
  const reload = useCallback(() => { load() }, [load])
  useRealtimeEvent('return.requested', reload)
  useRealtimeEvent('return.resolved', reload)
  useRealtimeEvent('reconnected', reload)

  const countOf = (r: PendingReturn) => Math.min(qty[r.id] ?? r.quantity, r.quantity) // A4

  async function confirm(r: PendingReturn) {
    setError('')
    setBusyId(r.id)
    try {
      await api(`/return-requests/${r.id}/confirm`, { method: 'POST', body: JSON.stringify({ confirmedQty: countOf(r) }) })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
      await load()
    }
  }

  return (
    <section aria-label="Xác nhận đồ trả">
      <h2>Đồ trả chờ xác nhận</h2>
      {rows === null && !error && <p>Đang tải…</p>}
      {rows?.length === 0 && <p>Không có đồ trả chờ xác nhận.</p>}
      {rows?.map((r) => (
        <form key={r.id} className="return-line" onSubmit={(e) => { e.preventDefault(); void confirm(r) }}>
          <div>
            <strong>Bàn {r.tables.join(', ') || '?'}</strong>: {r.menuItemName} ({r.saleUnitName})
            <div className="muted">Ghi {r.quantity} {unitLabel(r.byBottle, r.saleUnitName)} · {r.requestedBy} · {new Date(r.createdAt).toLocaleTimeString('vi-VN')}</div>
          </div>
          <div className="row">
            <Stepper label={`Số nhận ${r.menuItemName}`} value={countOf(r)} min={0} max={r.quantity} disabled={busyId !== null} onChange={(n) => setQty({ ...qty, [r.id]: n })} />
            <button disabled={busyId !== null}>
              {busyId === r.id ? 'Đang ghi…' : countOf(r) === r.quantity ? `Nhận đủ ${r.quantity}` : countOf(r) > 0 ? `Chỉ nhận ${countOf(r)}` : 'Không nhận được'}
            </button>
          </div>
        </form>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
