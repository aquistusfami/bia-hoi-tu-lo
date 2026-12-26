import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { type Supervisor, SupervisorFields } from './Cancel'
import { PrintButton } from './PrintButton'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'
import { Stepper } from './Stepper'

// Kiểm đồ và trả đồ chưa dùng (UC-E01 bước 4–7, A2–A5; BR-C08, BR-E02, BR-E04).
// API: backend/src/session/return-request.controller.ts. Thiết kế: docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 6.

interface ReturnableLine {
  lineId: number
  sentAt: string | null // giờ gửi của lượt gọi
  menuItemName: string
  saleUnitName: string
  returnable: boolean // nhập được số trả (P07); món khác chỉ đọc cho khách xác nhận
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
const time = (at: string | null) => (at ? new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '')

// BR-E02: món gọi nhiều lần gộp một dòng cho khách soát tổng, bên dưới là từng lượt gọi.
function groupLines(lines: ReturnableLine[]) {
  const groups = new Map<string, ReturnableLine[]>()
  for (const l of lines) {
    const key = `${l.menuItemName} (${l.saleUnitName})`
    groups.set(key, [...(groups.get(key) ?? []), l])
  }
  return [...groups].map(([key, rounds]) => {
    const sum = (f: (l: ReturnableLine) => number) => rounds.reduce((n, l) => n + f(l), 0)
    const [served, waived, returned] = [sum((l) => l.qtyServed), sum((l) => l.qtyWaived), sum((l) => l.qtyReturned)]
    return {
      key, rounds, served, waived, returned, billed: served - waived - returned, bottlesReturned: sum((l) => l.bottlesReturned),
      open: rounds.filter((l) => !l.pending && l.maxReturn > 0), maxReturn: sum((l) => (l.pending ? 0 : l.maxReturn)),
    }
  })
}
type Group = ReturnType<typeof groupLines>[number]

/** Phiếu kiểm đồ 80 mm (UC-E01 bước 5, BR-E02): không ghi giá, tiền. */
function CheckSlip({ tables, groups, at }: { tables: string[]; groups: Group[]; at: Date }) {
  const row = (left: string, right: string | number) => <div className="rr"><span>{left}</span><span>{right}</span></div>
  return (
    <>
      <h1>PHIẾU KIỂM ĐỒ</h1>
      <section>
        <div className="rr wrap"><span>Bàn</span><b>{tables.join(', ')}</b></div>
        {row('In lúc', at.toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }))}
      </section>
      <section>
        {groups.map((g) => (
          <div className="item" key={g.key}>
            <div className="rr"><b>{g.key}</b><b>{g.billed}</b></div>
            {g.billed !== g.served && row('Đã phục vụ', g.served)}
            {g.returned > 0 && row('Đã trả', g.returned)}
            {g.waived > 0 && row('Được miễn', g.waived)}
            {g.bottlesReturned > 0 && row('Đã trả lẻ', `${g.bottlesReturned} chai`)}
            {g.rounds.length > 1 && g.rounds.map((l) => <div key={l.lineId}>{row(`Gọi lúc ${time(l.sentAt)}`, l.qtyServed)}</div>)}
          </div>
        ))}
      </section>
      <footer>Quý khách kiểm tra số lượng.<br />Phiếu này không phải phiếu tính tiền.</footer>
    </>
  )
}

/**
 * Kiểm đồ cho phục vụ, thu ngân (UC-E01 bước 4–5, A2, A3, A5). Gắn vào trang thanh toán:
 * `<ReturnEntryPanel sessionId={id} tables={[...]} onChecked={() => setChecked(true)} />`, chỉ cho lập tạm tính khi đã kiểm đồ (BR-E02).
 * onEntering báo đang có số đồ trả nhập dở, trang cha không được đóng bảng này.
 * onChecked gọi khi: phiên không còn món phải trả tiền (A2), bấm "Đã kiểm đồ", hoặc mọi yêu cầu đã gửi được quầy bia xử lý.
 * Hai trường hợp sau ghi lại trên phiên để thu ngân ở quầy không phải kiểm lại.
 * needsApproval: thu ngân chỉ kiểm hộ khi quản ca duyệt bằng PIN, bình thường đợi phục vụ kiểm tại bàn.
 */
export function ReturnEntryPanel({ sessionId, tables, needsApproval = false, onChecked, onEntering }: { sessionId: number; tables: string[]; needsApproval?: boolean; onChecked: () => void; onEntering?: (entering: boolean) => void }) {
  const [lines, setLines] = useState<ReturnableLine[] | null>(null)
  const [qty, setQty] = useState<Record<string, number>>({}) // số trả theo món, gộp mọi lượt gọi
  const [sent, setSent] = useState<Set<number> | null>(null) // các dòng đã đọc cho khách lúc gửi, rút yêu cầu trả
  const [printedAt, setPrintedAt] = useState(() => new Date())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [recheck, setRecheck] = useState('') // riêng, kẻo thông báo của quầy che mất lời nhắc hỏi lại khách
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

  const groups = groupLines(lines ?? [])
  const typed = useRef({ groups, qty, busy })
  useEffect(() => { typed.current = { groups, qty, busy } })

  const requests = useRef({ sent: 0, displayed: 0 }) // phản hồi cũ về muộn không được ghi đè danh sách mới
  const load = useCallback(
    () => {
      const request = ++requests.current.sent
      return api<ReturnableLine[]>(`/sessions/${sessionId}/returnable-lines`)
        .then((r) => {
          if (request < requests.current.displayed) return
          requests.current.displayed = request
          const entered = typed.current.groups.filter((g) => Math.min(typed.current.qty[g.key] ?? 0, g.maxReturn) > 0)
          // Máy khác vừa ghi trả lượt đang định trừ: có thể là cùng chai đó, giữ số cũ thì trừ tiếp sang lượt khác (BR-E03).
          const taken = typed.current.busy ? [] : entered.filter((g) => g.open.some((o) => {
            const now = r.find((l) => l.lineId === o.lineId)
            return !now || now.pending || now.maxReturn < o.maxReturn
          })).map((g) => g.key)
          if (taken.length) {
            setQty((q) => Object.fromEntries(Object.entries(q).filter(([key]) => !taken.includes(key))))
            setRecheck(`Đồ trả của ${taken.join(', ')} vừa thay đổi. Hỏi lại khách rồi nhập lại số trả nếu còn.`)
            setSent(null) // chưa hỏi lại khách thì quầy xác nhận xong cũng không tự ghi đã kiểm đồ (BR-E02)
          }
          setLines(r)
          const waiting = r.some((l) => l.pending)
          if (r.length === 0) onCheckedRef.current() // A2: không còn món phải trả tiền
          else if (sent && !waiting) {
            // Đang nhập số trả món khác thì chưa kiểm xong, để người dùng tự bấm.
            if (entered.length) return setSent(null)
            // Món mới thêm trong lúc chờ quầy thì chưa đọc cho khách, không tự xác nhận.
            if (!needsApproval && r.every((l) => sent.has(l.lineId))) return finish(r[0].lineVersion)
          }
        })
        .catch((e: Error) => { if (request >= requests.current.displayed) setError(e.message) })
    },
    [sessionId, sent, finish, needsApproval],
  )

  useEffect(() => { load() }, [load])
  useRealtimeRooms([`session:${sessionId}`])
  const reload = useCallback(() => { load() }, [load])
  useRealtimeEvent<{ status?: string; lineId: number; quantity: number; confirmedQty: number }>('return.changed', useCallback((e) => {
    if (e.status === 'CONFIRMED') {
      const line = typed.current.groups.flatMap((g) => g.rounds).find((l) => l.lineId === e.lineId)
      setNotice(e.confirmedQty < e.quantity // A4
        ? `Quầy bia chỉ nhận ${e.confirmedQty}/${e.quantity}${line ? ` ${unitLabel(line.byBottle, line.saleUnitName)} ${line.menuItemName}` : ''}.`
        : 'Quầy bia đã xác nhận đồ trả.')
    }
    load()
  }, [load]))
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
  const qtyOf = (g: Group) => Math.min(qty[g.key] ?? 0, g.maxReturn)
  const picked = groups.some((g) => qtyOf(g) > 0)
  useEffect(() => { onEntering?.(picked) }, [onEntering, picked])

  async function submit(e: { currentTarget: HTMLElement }) {
    if (!lines) return
    const blank = e.currentTarget.closest('section')!.querySelector<HTMLInputElement>('.return-line input:invalid')
    if (blank) return void blank.reportValidity() // ô số đang xóa trắng: không gửi số cũ
    setError('')
    setNotice('')
    setRecheck('')
    // Đồ chưa mở thường thuộc lượt gọi sau cùng nên trừ từ lượt đó trước.
    const items = groups.flatMap((g) => {
      let left = qtyOf(g)
      return [...g.open].reverse().flatMap((l) => {
        const quantity = Math.min(left, l.maxReturn)
        left -= quantity
        return quantity > 0 ? [{ orderLineId: l.lineId, quantity, version: l.version }] : []
      })
    })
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
      // Mất phản hồi thì máy chủ có thể đã nhận, hai mã kia là máy khác vừa ghi. Bỏ số đang chọn,
      // nếu không lần bấm sau trừ tiếp sang lượt gọi trước đó.
      if (!codeOf(err) || codeOf(err) === 'LINE_CHANGED' || codeOf(err) === 'RETURN_PENDING') {
        setQty({})
        await load()
      }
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
            : <p>Đọc từng món hoặc đưa phiếu kiểm đồ cho khách xác nhận. Khách trả lại chai, lon còn nguyên nắp, gói chưa bóc thì nhập số trả; dòng két nhập theo số chai.</p>}
          {groups.map((g) => {
            const [first] = g.rounds
            return (
              <div key={g.key} className="return-line">
                <div>
                  <strong>{first.menuItemName}</strong> ({first.saleUnitName})
                  <div className="muted">
                    Đã phục vụ {g.served}
                    {first.byBottle && ` × ${first.bottlesPerUnit} chai`}
                    {g.waived > 0 && ` · miễn ${g.waived}`}
                    {g.returned > 0 && ` · đã trả ${g.returned}`}
                    {g.bottlesReturned > 0 && ` · đã trả ${g.bottlesReturned} chai`}
                    {g.billed !== g.served && ` · còn tính tiền ${g.billed}`}
                  </div>
                  {g.rounds.length > 1 && (
                    <div className="muted">{g.rounds.length} lượt gọi: {g.rounds.map((l) => `${time(l.sentAt)} × ${l.qtyServed}`).join(', ')}</div>
                  )}
                  {g.rounds.map((l) => l.pending && (
                    <div key={l.lineId} className="row">
                      <span>Chờ quầy bia xác nhận {l.pending.quantity} {unitLabel(l.byBottle, l.saleUnitName)} ({l.pending.requestedBy})</span>
                      <button type="button" className="secondary" disabled={busy} onClick={() => withdraw(l.pending!.id)}>Rút yêu cầu</button>
                    </div>
                  ))}
                </div>
                {first.returnable && g.maxReturn > 0 && (
                  <div className="row">
                    <span>Trả</span>
                    <Stepper label={`Số trả ${g.key}`} value={qtyOf(g)} min={0} max={g.maxReturn} disabled={busy} onChange={(n) => { setRecheck(''); setQty({ ...qty, [g.key]: n }) }} />
                    <span>/ {g.maxReturn} {unitLabel(first.byBottle, first.saleUnitName)}</span>
                  </div>
                )}
              </div>
            )
          })}
          <div className="row">
            {lines.some((l) => l.returnable) && <button type="button" className={picked ? undefined : 'secondary'} disabled={busy || !picked} onClick={submit}>Gửi quầy xác nhận</button>}
            {!needsApproval && <button type="button" className={picked ? 'secondary' : undefined} disabled={busy || waiting || picked} onClick={() => void finish(lines[0].lineVersion)}>Đã kiểm đồ</button>}
            <PrintButton label="In phiếu kiểm đồ" before={async () => { setPrintedAt(new Date()); return true }}>
              <CheckSlip tables={tables} groups={groups} at={printedAt} />
            </PrintButton>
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
      {recheck && <p className="notice" role="alert">{recheck}</p>}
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
