import { allTables, matchesTable } from './table-filter'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { readyQty, type ReadyQty } from './ready-alert'
import { useRealtimeEvent } from './realtime'

// UC-A04 đón khách, mở phiên; UC-D01 chuyển bàn; UC-D02 ghép bàn, gộp phiên; UC-F04 kết thúc phiên; UC-F05 dọn bàn.
// API: backend/src/catalog/table.controller.ts, backend/src/session/session-*.controller.ts.
type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'NEEDS_CLEANING' | 'OUT_OF_SERVICE'
interface Table { id: number; code: string; capacity: number; status: TableStatus }
interface Area { id: number; name: string; tables: Table[] }
interface MySession { id: number; status: string; tables: { id: number; code: string }[] }
// /checkout/sessions (phục vụ, thu ngân, quản ca) cho số khách, giờ vào; /ready-lines (phục vụ) cho món chờ mang.
interface BusyInfo { id: number; status: string; guestCount: number; openedAt: string; tables: string[]; hasCharge: boolean }
interface ReadyLine extends ReadyQty { tables: { code: string }[] }
interface MergePreview { sessionId: number; status: string; orderCount: number; paidAmount: number }
interface HeldTable { tableId: number; code: string; arrivalTime: string }

const minutesSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`

const statusText: Record<TableStatus, string> = {
  AVAILABLE: 'Trống',
  OCCUPIED: 'Có khách',
  NEEDS_CLEANING: 'Chờ dọn',
  OUT_OF_SERVICE: 'Ngừng sử dụng',
}
const sessionText: Record<string, string> = { AWAITING_PAYMENT: 'Chờ thanh toán', PAID: 'Đã thanh toán' }
const guestChoices = [1, 2, 3, 4, 5, 6, 7, 8]

/** Khung ghép, gộp, chuyển bàn nằm dưới sơ đồ: cuộn tới khi vừa mở để không phải tự tìm. */
const reveal = (el: HTMLElement | null) => { el?.scrollIntoView?.({ block: 'start' }) }

/** Cốc bia vàng: chỉ dùng cho món đã xong, chờ mang ra. */
const BeerGlass = () => (
  <svg viewBox="0 0 24 28" width="17" height="20" aria-hidden="true">
    <path fill="#e08a00" stroke="#2a1b00" strokeWidth="1.6" d="M4.6 7h14.8l-1.7 18.5H6.3z" />
    <path fill="#fff" stroke="#2a1b00" strokeWidth="1.6" d="M5.6 11.2a3.3 3.3 0 0 1-1.3-6.3 4 4 0 0 1 6-2.7 4.2 4.2 0 0 1 6.3.5 3.6 3.6 0 0 1 2.4 8.2c-1 .7-2.4.6-3.2-.2-.6 1.7-2.8 1.8-3.6.3-1.2 1.7-3.6 1.6-4.2-.1-.6.6-1.6.7-2.4.3z" />
  </svg>
)

// BR-G05: lý do chuyển bàn chọn từ danh sách (session-transfer.service.ts).
const reasons = {
  CUSTOMER_CHANGED_MIND: 'Khách đổi ý',
  PARTY_GREW: 'Khách đông thêm',
  TABLE_NOISY_OR_BROKEN: 'Bàn ồn hoặc hỏng',
  RECORDING_MISTAKE: 'Nhầm khi ghi',
  OTHER: 'Khác',
} as const

// onOpenSession: chạm bàn đang có khách để mở phiên đó (phục vụ: gọi món UC-B01, thu ngân/quản ca: thanh toán UC-E01).
// areaIds: khu người dùng nhận khi vào ca (BR-F02), sơ đồ mở sẵn các khu này.
export function FloorPlan({ onChange, onOpenSession, areaIds = [] }: { onChange: () => void; onOpenSession?: (sessionId: number) => void; areaIds?: number[] }) {
  const [filter, setFilter] = useState(allTables)
  const [onlyFree, setOnlyFree] = useState(false)
  const [onlyMine, setOnlyMine] = useState(false)
  const [myAreas, setMyAreas] = useState(true)
  const [areas, setAreas] = useState<Area[]>([])
  const [sessions, setSessions] = useState<MySession[]>([])
  const [busyInfo, setBusyInfo] = useState<BusyInfo[]>([])
  const [paidIds, setPaidIds] = useState<number[]>([]) // bàn đã trả đủ, khách chưa rời
  const [late, setLate] = useState<string[]>([]) // mã bàn có món chờ quá P06 (BR-B09)
  const [ready, setReady] = useState<ReadyLine[]>([])
  const [held, setHeld] = useState<HeldTable[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [guests, setGuests] = useState('')
  const [cleaning, setCleaning] = useState<{ id: number; code: string } | null>(null)
  const [moving, setMoving] = useState<{ sessionId: number; from: number; to: string; reason: keyof typeof reasons; note: string } | null>(null)
  const [picking, setActive] = useState<{ sessionId: number; code: string } | null>(null)
  const [attaching, setAttaching] = useState<{ sessionId: number; code: string; tableIds: number[]; reason: keyof typeof reasons; note: string } | null>(null)
  const [merging, setMerging] = useState<{ sessionId: number; code: string; otherTableId: number; otherSessionId: number; preview: MergePreview | null; confirmed: boolean } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const infoFails = useRef(0)
  const readyFails = useRef(0)
  const load = useCallback(() => {
    // /sessions/open chỉ cho phục vụ; thu ngân, quản ca xem sơ đồ không có danh sách phiên của mình.
    // BR-A04: cập nhật sơ đồ và danh sách giữ bàn cùng lúc.
    return Promise.all([
      api<Area[]>('/floor-plan'),
      api<MySession[]>('/sessions/open').catch(() => []),
      api<HeldTable[]>('/reservations/held-tables'),
    ]).then(async ([plan, mine, heldTables]) => {
      setAreas(plan)
      setSessions(mine)
      setHeld(heldTables)
      const heldIds = new Set(heldTables.map((h) => h.tableId))
      const free = new Set(plan.flatMap((a) => a.tables)
        .filter((t) => t.status === 'AVAILABLE' && !heldIds.has(t.id)).map((t) => t.id))
      setPicked((p) => p.filter((id) => free.has(id)))
      setMoving((m) => m?.to && !free.has(Number(m.to)) ? { ...m, to: '' } : m)
      setAttaching((a) => a && { ...a, tableIds: a.tableIds.filter((id) => free.has(id)) })
      // Thông tin phụ: lỗi một nhịp thì giữ số cũ để khung bàn đang mở không chớp tắt;
      // lỗi hai nhịp liền thì bỏ, tránh mở nhầm phiên đã chuyển sang bàn khác.
      const [info, lines, overdue] = await Promise.allSettled([
        api<BusyInfo[]>('/checkout/sessions'),
        api<ReadyLine[]>('/ready-lines'),
        api<{ tableCodes: string[] }[]>('/overdue-lines'),
      ])
      infoFails.current = info.status === 'fulfilled' ? 0 : infoFails.current + 1
      if (info.status === 'fulfilled') {
        setBusyInfo(info.value)
        // Danh sách này không có phiên Đã thanh toán: bàn còn khách mà không nằm trong đó là đã trả đủ (BR-E14).
        const unpaid = new Set(info.value.flatMap((s) => s.tables))
        setPaidIds(plan.flatMap((a) => a.tables).filter((t) => t.status === 'OCCUPIED' && !unpaid.has(t.code)).map((t) => t.id))
      } else if (infoFails.current > 1) { setBusyInfo([]); setPaidIds([]) }
      if (overdue.status === 'fulfilled') setLate(overdue.value.flatMap((l) => l.tableCodes))
      readyFails.current = lines.status === 'fulfilled' ? 0 : readyFails.current + 1
      if (lines.status === 'fulfilled') setReady(lines.value)
      else if (readyFails.current > 1) setReady([])
    }).catch((e: Error) => setError(e.message))
  }, [])
  // Backend chưa phát sự kiện khi bàn đổi trạng thái nên tải lại mỗi 15 giây, như danh sách thu ngân (PaymentPage).
  useEffect(() => {
    void load()
    const timer = setInterval(() => void load(), 15_000)
    return () => clearInterval(timer)
  }, [load])
  const reload = useCallback(() => { void load() }, [load])
  useRealtimeEvent('reconnected', reload)
  useRealtimeEvent('line.ready', reload) // BR-B09: món xong thì cờ hiện ngay, không đợi nhịp 15 giây
  useRealtimeEvent('line.ready_undone', reload)

  // at: các phiên phải còn ngồi đúng bàn. Sơ đồ có thể cũ tới 15 giây, trong lúc đó bàn đã đổi khách thì không ghép, gộp nhầm.
  async function run(path: string, body: unknown, at: { id: number; code: string }[] = []) {
    setBusy(true)
    setError('')
    try {
      if (at.length) {
        const [mine, info] = await Promise.all([api<MySession[]>('/sessions/open').catch(() => []), api<BusyInfo[]>('/checkout/sessions')])
        const moved = at.find(({ id, code }) => !mine.some((s) => s.id === id && s.tables.some((t) => t.code === code))
          && !info.some((s) => s.id === id && s.tables.includes(code)))
        if (moved) throw new Error(`Bàn ${moved.code} vừa đổi khách, chọn lại bàn trên sơ đồ`)
      }
      await api(path, { method: 'POST', body: JSON.stringify(body) })
      await load()
      onChange()
      return true
    } catch (e) {
      setError((e as Error).message)
      await load()
      return false
    } finally {
      setBusy(false)
    }
  }

  async function open() {
    if (await run('/sessions', { guestCount: Number(guests), tableIds: picked })) {
      setPicked([])
      setGuests('')
    }
  }

  async function transfer() {
    if (!moving) return
    const { sessionId, from, to, reason, note } = moving
    if (await run(`/sessions/${sessionId}/transfer-table`, { fromTableId: from, toTableId: Number(to), reason, note: note || undefined }))
      setMoving(null)
  }

  async function attach() {
    if (!attaching) return
    const { sessionId, code, tableIds, reason, note } = attaching
    if (await run(`/sessions/${sessionId}/attach-tables`, { tableIds, reason, note: note || undefined }, [{ id: sessionId, code }])) setAttaching(null)
  }

  async function pickMergeTable(tableId: number) {
    if (!merging) return
    if (!tableId) {
      setMerging({ ...merging, otherTableId: 0, otherSessionId: 0, preview: null, confirmed: false })
      return
    }
    const table = areas.flatMap((a) => a.tables).find((t) => t.id === tableId)
    const sid = mineOf(tableId)?.id ?? (table ? infoOf(table.code)?.id : undefined)
    if (!sid) {
      setError('Không tìm thấy phiên của bàn đã chọn')
      return
    }
    setMerging({ ...merging, otherTableId: tableId, otherSessionId: sid, preview: null, confirmed: false })
    try {
      const preview = await api<MergePreview>(`/sessions/${sid}/merge-preview`)
      setMerging((m) => (m && m.otherTableId === tableId ? { ...m, preview } : m))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function merge() {
    if (!merging || !merging.otherSessionId) return
    const at = [{ id: merging.sessionId, code: merging.code }, { id: merging.otherSessionId, code: tables.find((t) => t.id === merging.otherTableId)?.code ?? '' }]
    if (await run(`/sessions/${merging.sessionId}/merge`, { mergeSessionId: merging.otherSessionId, customersConfirmed: true }, at)) setMerging(null)
  }

  const infoOf = (code: string) => busyInfo.find((s) => s.tables.includes(code))
  const mineOf = (id: number) => sessions.find((s) => s.tables.some((t) => t.id === id))
  const readyAt = (code: string) => ready.filter((l) => l.tables.some((t) => t.code === code)).reduce((n, l) => n + readyQty(l), 0)
  const heldAt = (code: string) => held.find((h) => h.code === code)
  // mine có cả phiên Đã thanh toán (BR-B01); info (/checkout/sessions) có phiên của mọi người (BR-B07).
  const statusOf = (t: Table) => (t.status === 'OCCUPIED' ? mineOf(t.id)?.status ?? infoOf(t.code)?.status ?? (paidIds.includes(t.id) ? 'PAID' : undefined) : undefined)

  const tables = areas.flatMap((a) => a.tables)
  const free = tables.filter((t) => t.status === 'AVAILABLE' && !heldAt(t.code))
  const paying = tables.filter((t) => statusOf(t) === 'AWAITING_PAYMENT').length
  const paid = tables.filter((t) => statusOf(t) === 'PAID').length
  const counts = [
    { cls: 'AVAILABLE', text: 'Trống', n: free.length },
    { cls: 'OCCUPIED', text: 'Có khách', n: tables.filter((t) => t.status === 'OCCUPIED').length - paying - paid },
    { cls: 'pay', text: 'Chờ thanh toán', n: paying },
    { cls: 'NEEDS_CLEANING', text: 'Chờ dọn', n: tables.filter((t) => t.status === 'NEEDS_CLEANING').length },
    { cls: 'paid', text: 'Đã thanh toán', n: paid },
    { cls: 'booked', text: 'Đã đặt', n: tables.filter((t) => t.status === 'AVAILABLE').length - free.length },
    { cls: 'OUT_OF_SERVICE', text: 'Ngừng sử dụng', n: tables.filter((t) => t.status === 'OUT_OF_SERVICE').length },
  ].filter((c, i) => i < 4 || c.n > 0)
  const readyTotal = ready.reduce((n, l) => n + readyQty(l), 0)
  const pickedTables = tables.filter((t) => picked.includes(t.id))
  const seats = pickedTables.reduce((n, t) => n + t.capacity, 0)
  const hasMyAreas = areas.some((a) => areaIds.includes(a.id)) && areas.some((a) => !areaIds.includes(a.id))
  const inMyAreas = hasMyAreas && myAreas
  // Đang gõ tìm số bàn thì tìm cả quán, kẻo bàn ở khu khác báo là không có.
  const visible = areas.filter((a) => !inMyAreas || !!filter.code.trim() || areaIds.includes(a.id)).map((area) => ({
    ...area,
    tables: area.tables.filter((t) => matchesTable(filter, area.name, t.code) && (!onlyFree || free.includes(t)) && (!onlyMine || !!mineOf(t.id))),
  })).filter((area) => area.tables.length)
  // Bàn vừa được máy khác chuyển hoặc trả thì đóng khung, để "Khách đã rời" không đóng nhầm phiên đang ngồi bàn khác.
  const pickedTable = tables.find((t) => t.code === picking?.code && t.status === 'OCCUPIED')
  const active = pickedTable && (mineOf(pickedTable.id)?.id ?? infoOf(pickedTable.code)?.id) === picking?.sessionId ? picking : null
  const activeMine = active && sessions.find((s) => s.id === active.sessionId)
  const activeInfo = active && busyInfo.find((s) => s.id === active.sessionId)
  const startMove = (s: MySession, from = s.tables[0]?.id ?? 0) => {
    setAttaching(null)
    setMerging(null)
    setMoving({ sessionId: s.id, from, to: '', reason: 'CUSTOMER_CHANGED_MIND', note: '' })
  }
  // BR-A11: khách đông thì thêm bàn liền kề, nên bàn cùng khu vực đứng trước.
  const nearFirst = (code: string) => {
    const near = areas.find((a) => a.tables.some((t) => t.code === code))?.tables ?? []
    return [...free.filter((t) => near.includes(t)), ...free.filter((t) => !near.includes(t))]
  }
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  // Mỗi phiên chỉ hiện một bàn đại diện khi chọn phiên để gộp.
  const mergeChoices = (() => {
    if (!merging) return []
    const seen = new Set<number>()
    return areas.flatMap((a) => a.tables)
      .filter((t) => t.status === 'OCCUPIED')
      .map((t) => ({ table: t, sid: mineOf(t.id)?.id ?? infoOf(t.code)?.id }))
      .filter((x): x is { table: Table; sid: number } => {
        if (!x.sid || x.sid === merging.sessionId || seen.has(x.sid)) return false
        seen.add(x.sid)
        return true
      })
  })()

  return (
    <section>
      <div className="floor-title">
        <h2>Sơ đồ bàn</h2>
        <label className="choice"><input type="checkbox" checked={onlyFree} onChange={(e) => { setOnlyFree(e.target.checked); setOnlyMine(false) }} />Chỉ bàn trống</label>
      </div>
      <div className="legend">
        {counts.map((c) => <span key={c.cls}><i className={`swatch ${c.cls}`} />{c.text} <strong>{c.n}</strong></span>)}
        {readyTotal > 0 && <span><span className="flag"><BeerGlass />{readyTotal}</span>phần chờ mang ra</span>}
      </div>
      <input className="find-table" type="search" aria-label="Tìm số bàn" placeholder="Tìm số bàn" value={filter.code} onChange={(e) => setFilter({ ...filter, code: e.target.value })} />
      <div className="chips" role="group" aria-label="Khu vực">
        {hasMyAreas && (
          <button type="button" className="chip" aria-pressed={inMyAreas} onClick={() => { setMyAreas(true); setOnlyMine(false); setFilter({ ...filter, area: '' }) }}>Khu của tôi</button>
        )}
        {['', ...areas.map((a) => a.name)].map((name) => (
          <button key={name} type="button" className="chip" aria-pressed={!onlyMine && !inMyAreas && filter.area === name} onClick={() => { setMyAreas(false); setOnlyMine(false); setFilter({ ...filter, area: name }) }}>{name || 'Tất cả'}</button>
        ))}
        {(sessions.length > 0 || onlyMine) && (
          <button type="button" className="chip" aria-pressed={onlyMine} onClick={() => { setMyAreas(false); setOnlyMine(true); setOnlyFree(false); setFilter({ ...filter, area: '' }) }}>Bàn của tôi</button>
        )}
      </div>
      {areas.length > 0 && free.length === 0 && <p role="status">Không còn bàn phù hợp. Vui lòng báo khách chờ hoặc từ chối nhận khách.</p>}
      {!!areas.length && !visible.length && (
        <div className="row">
          <span role="status">Không có bàn khớp bộ lọc.</span>
          <button className="secondary" onClick={() => { setFilter(allTables); setMyAreas(false); setOnlyFree(false); setOnlyMine(false) }}>Xóa bộ lọc</button>
        </div>
      )}
      {visible.map((area) => (
        <div key={area.id} className="area">
          <h3>{area.name}</h3>
          <div className="table-grid">
            {area.tables.map((t) => {
              const info = t.status === 'OCCUPIED' ? infoOf(t.code) : undefined
              const mine = t.status === 'OCCUPIED' ? mineOf(t.id) : undefined
              const sid = mine?.id ?? info?.id
              const st = statusOf(t)
              const joined = info?.tables ?? mineOf(t.id)?.tables.map((x) => x.code) ?? []
              const waiting = t.status === 'OCCUPIED' ? readyAt(t.code) : 0
              const booked = t.status === 'AVAILABLE' ? heldAt(t.code) : undefined
              return (
                <button
                  key={t.id}
                  className={`table-tile ${t.status}${st === 'AWAITING_PAYMENT' ? ' pay' : st === 'PAID' ? ' paid' : ''}`}
                  disabled={busy || !!booked || !(t.status === 'AVAILABLE' || t.status === 'NEEDS_CLEANING' || (!!onOpenSession && !!sid))}
                  aria-pressed={t.status === 'AVAILABLE' ? picked.includes(t.id) : undefined}
                  onClick={() => {
                    if (t.status === 'AVAILABLE') { setCleaning(null); toggle(t.id) }
                    else if (t.status === 'NEEDS_CLEANING') { setPicked([]); setCleaning({ id: t.id, code: t.code }) }
                    else if (sid) setActive({ sessionId: sid, code: t.code })
                  }}
                >
                  <span className="code">{t.code}</span>
                  <span className="st">{(st && sessionText[st]) || statusText[t.status]}</span>
                  <span className="meta">
                    {t.status === 'NEEDS_CLEANING' ? 'Chạm khi đã dọn'
                      : t.status === 'OUT_OF_SERVICE' ? 'Không nhận khách'
                      : st === 'PAID' ? 'Chờ khách rời'
                      : info ? `${info.guestCount} khách · ${minutesSince(info.openedAt)} phút`
                      : `${t.capacity} chỗ`}
                  </span>
                  {joined.length > 1 && <span className="joined">Ghép {joined.join(', ')}</span>}
                  {t.status === 'OCCUPIED' && late.includes(t.code) && <span className="slow">Món chậm</span>}
                  {waiting > 0 && <span className="flag" role="img" aria-label={`${waiting} phần chờ mang ra`}><BeerGlass />{waiting}</span>}
                  {booked && (
                    <span className="held">Đã đặt {new Date(booked.arrivalTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      ))}

      {cleaning && (
        <div className="opener">
          <span className="opener-title">Bàn {cleaning.code} đã dọn xong?</span>
          <button disabled={busy} onClick={() => { void run(`/tables/${cleaning.id}/cleaned`, {}); setCleaning(null) }}>Đã dọn</button>
          <button className="secondary" onClick={() => setCleaning(null)}>Chưa</button>
        </div>
      )}

      {picked.length > 0 && (
        <div className="opener">
          <span className="opener-title">Mở bàn {pickedTables.map((t) => t.code).join(', ')} · {seats} chỗ</span>
          <div className="guests" role="group" aria-label="Chọn số khách">
            <span>Số khách</span>
            {guestChoices.map((n) => (
              <button key={n} type="button" className="chip" aria-pressed={guests === String(n)} aria-label={`${n} khách`} onClick={() => setGuests(String(n))}>{n}</button>
            ))}
            <input type="number" min={1} inputMode="numeric" aria-label="Số khách khác" placeholder="Khác" value={guests} onFocus={(e) => e.target.select()} onChange={(e) => setGuests(e.target.value)} />
          </div>
          {/* BR-A11: chỉ nhắc, nhân viên vẫn quyết định. */}
          {Number(guests) > seats && <span className="opener-title" role="status">Quá số chỗ, có thể chạm thêm bàn trống bên cạnh.</span>}
          <button disabled={busy || !(Number(guests) >= 1)} onClick={() => void open()}>{Number(guests) >= 1 ? `Mở bàn, ${guests} khách` : 'Chọn số khách'}</button>
          <button className="secondary" onClick={() => setPicked([])}>Bỏ chọn</button>
        </div>
      )}

      {active && (
        <div className="opener">
          <span className="opener-title">Bàn {active.code}{activeMine && ` · ${sessionText[activeMine.status] ?? 'Đang phục vụ'}`}</span>
          {onOpenSession && (
            <button disabled={busy} onClick={() => { const id = active.sessionId; setActive(null); onOpenSession(id) }}>Mở phiên</button>
          )}
          {activeMine?.status === 'PAID' && (
            <button disabled={busy} onClick={() => { setActive(null); void run(`/sessions/${activeMine.id}/close`, { guestsLeft: true }) }}>Khách đã rời</button>
          )}
          {/* BR-E16: mở nhầm, khách chưa gọi món hoặc món đã miễn hết thì đóng được, không cần thanh toán. */}
          {activeInfo?.hasCharge === false && (
            <button className="secondary" disabled={busy} onClick={() => { setActive(null); void run(`/sessions/${activeInfo.id}/close`, { guestsLeft: true }) }}>Khách đã rời, không phải trả tiền</button>
          )}
          {activeMine && (
            <button className="secondary" disabled={busy || free.length === 0} onClick={() => { startMove(activeMine, activeMine.tables.find((t) => t.code === active.code)?.id); setActive(null) }}>Chuyển bàn</button>
          )}
          <button
            className="secondary"
            disabled={busy || free.length === 0}
            onClick={() => {
              setAttaching({ sessionId: active.sessionId, code: active.code, tableIds: [], reason: 'PARTY_GREW', note: '' })
              setMerging(null)
              setMoving(null)
              setActive(null)
            }}
          >
            Ghép bàn
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              setMerging({ sessionId: active.sessionId, code: active.code, otherTableId: 0, otherSessionId: 0, preview: null, confirmed: false })
              setAttaching(null)
              setMoving(null)
              setActive(null)
            }}
          >
            Gộp với phiên khác
          </button>
          <button className="secondary" onClick={() => setActive(null)}>Đóng</button>
        </div>
      )}

      {sessions.length > 0 && <h3>Bàn tôi phụ trách</h3>}
      {sessions.map((s) => (
        <div key={s.id} className="row session-row">
          <span><strong>Bàn {s.tables.map((t) => t.code).join(', ')}</strong> · {sessionText[s.status] ?? 'Đang phục vụ'}</span>
          <button className="secondary" disabled={busy} onClick={() => startMove(s)}>
            Chuyển bàn
          </button>
          {s.status === 'PAID' && (
            <button disabled={busy} onClick={() => void run(`/sessions/${s.id}/close`, { guestsLeft: true })}>Khách đã rời</button>
          )}
        </div>
      ))}

      {moving && (
        <div className="transfer" ref={reveal}>
          <h3>Chuyển bàn {sessions.find((s) => s.id === moving.sessionId)?.tables.map((t) => t.code).join(', ')}</h3>
          <label>
            Từ bàn
            <select value={moving.from} onChange={(e) => setMoving({ ...moving, from: Number(e.target.value) })}>
              {sessions.find((s) => s.id === moving.sessionId)?.tables.map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
            </select>
          </label>
          <label>
            Sang bàn trống
            <select value={moving.to} onChange={(e) => setMoving({ ...moving, to: e.target.value })}>
              <option value="">Chọn bàn</option>
              {free.map((t) => <option key={t.id} value={t.id}>{t.code} ({t.capacity} chỗ)</option>)}
            </select>
          </label>
          <label>
            Lý do
            <select value={moving.reason} onChange={(e) => setMoving({ ...moving, reason: e.target.value as keyof typeof reasons })}>
              {Object.entries(reasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {moving.reason === 'OTHER' && (
            <label>
              Ghi chú
              <input value={moving.note} onChange={(e) => setMoving({ ...moving, note: e.target.value })} />
            </label>
          )}
          <div className="row">
            <button disabled={busy || !moving.to || (moving.reason === 'OTHER' && !moving.note.trim())} onClick={() => void transfer()}>Chuyển</button>
            <button className="secondary" onClick={() => setMoving(null)}>Hủy</button>
          </div>
        </div>
      )}

      {attaching && (
        <div className="transfer" ref={reveal}>
          <h3>Ghép thêm bàn vào bàn {attaching.code}</h3>
          {free.length === 0 && <p>Không còn bàn trống để ghép.</p>}
          <div className="row pick-tables">
          {nearFirst(attaching.code).map((t) => (
            <label key={t.id} className="choice">
              <input
                type="checkbox"
                checked={attaching.tableIds.includes(t.id)}
                onChange={() => setAttaching({
                  ...attaching,
                  tableIds: attaching.tableIds.includes(t.id) ? attaching.tableIds.filter((x) => x !== t.id) : [...attaching.tableIds, t.id],
                })}
              />
              {t.code} ({t.capacity} chỗ)
            </label>
          ))}
          </div>
          <label>
            Lý do
            <select value={attaching.reason} onChange={(e) => setAttaching({ ...attaching, reason: e.target.value as keyof typeof reasons })}>
              {Object.entries(reasons).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {attaching.reason === 'OTHER' && (
            <label>
              Ghi chú
              <input value={attaching.note} onChange={(e) => setAttaching({ ...attaching, note: e.target.value })} />
            </label>
          )}
          <div className="row">
            <button
              disabled={busy || attaching.tableIds.length === 0 || (attaching.reason === 'OTHER' && !attaching.note.trim())}
              onClick={() => void attach()}
            >
              Ghép bàn
            </button>
            <button className="secondary" onClick={() => setAttaching(null)}>Hủy</button>
          </div>
        </div>
      )}

      {merging && (
        <div className="transfer" ref={reveal}>
          <h3>Gộp phiên khác vào phiên bàn {merging.code}</h3>
          <label>
            Phiên sẽ gộp vào phiên này
            <select value={merging.otherTableId || ''} onChange={(e) => void pickMergeTable(Number(e.target.value))}>
              <option value="">Chọn bàn của phiên kia</option>
              {mergeChoices.map(({ table }) => <option key={table.id} value={table.id}>{table.code} ({table.capacity} chỗ)</option>)}
            </select>
          </label>
          {mergeChoices.length === 0 && <p>Không có phiên khác đang mở để gộp.</p>}
          {merging.preview && (
            <p>
              Phiên bàn {areas.flatMap((a) => a.tables).find((t) => t.id === merging.otherTableId)?.code} có {merging.preview.orderCount} order,
              đã trả {vnd(merging.preview.paidAmount)}. Toàn bộ order, hóa đơn và khoản đã trả sẽ chuyển sang phiên bàn {merging.code};
              phiên kia đóng lại.
            </p>
          )}
          <label className="inline">
            <input type="checkbox" checked={merging.confirmed} onChange={(e) => setMerging({ ...merging, confirmed: e.target.checked })} />
            Hai nhóm khách đã đồng ý gộp bàn
          </label>
          <div className="row">
            <button disabled={busy || !merging.preview || !merging.confirmed} onClick={() => void merge()}>Gộp phiên</button>
            <button className="secondary" onClick={() => setMerging(null)}>Hủy</button>
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
