import { allTables, matchesTable } from './table-filter'
import { TableFilter } from './TableFilter'
import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { useRealtimeEvent } from './realtime'

// UC-A04 đón khách, mở phiên; UC-D01 chuyển bàn; UC-D02 ghép bàn, gộp phiên; UC-F04 kết thúc phiên; UC-F05 dọn bàn.
// API: backend/src/catalog/table.controller.ts, backend/src/session/session-*.controller.ts.
type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'NEEDS_CLEANING' | 'OUT_OF_SERVICE'
interface Table { id: number; code: string; capacity: number; status: TableStatus }
interface Area { id: number; name: string; tables: Table[] }
interface MySession { id: number; status: string; tables: { id: number; code: string }[] }
// /checkout/sessions (phục vụ, thu ngân, quản ca) cho số khách, giờ vào; /ready-lines (phục vụ) cho món chờ mang.
interface BusyInfo { id: number; status: string; guestCount: number; openedAt: string; tables: string[] }
interface ReadyLine { tables: { code: string }[]; qtyReadyToServe: number }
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
// BR-G05: lý do chuyển bàn chọn từ danh sách (session-transfer.service.ts).
const reasons = {
  CUSTOMER_CHANGED_MIND: 'Khách đổi ý',
  PARTY_GREW: 'Khách đông thêm',
  TABLE_NOISY_OR_BROKEN: 'Bàn ồn hoặc hỏng',
  RECORDING_MISTAKE: 'Nhầm khi ghi',
  OTHER: 'Khác',
} as const

// onOpenSession: chạm bàn đang có khách để mở phiên đó (phục vụ: gọi món UC-B01, thu ngân/quản ca: thanh toán UC-E01).
export function FloorPlan({ onChange, onOpenSession }: { onChange: () => void; onOpenSession?: (sessionId: number) => void }) {
  const [filter, setFilter] = useState(allTables)
  const [onlyFree, setOnlyFree] = useState(false)
  const [areas, setAreas] = useState<Area[]>([])
  const [sessions, setSessions] = useState<MySession[]>([])
  const [busyInfo, setBusyInfo] = useState<BusyInfo[]>([])
  const [ready, setReady] = useState<ReadyLine[]>([])
  const [held, setHeld] = useState<HeldTable[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [guests, setGuests] = useState('')
  const [cleaning, setCleaning] = useState<{ id: number; code: string } | null>(null)
  const [moving, setMoving] = useState<{ sessionId: number; from: number; to: string; reason: keyof typeof reasons; note: string } | null>(null)
  const [active, setActive] = useState<{ sessionId: number; code: string } | null>(null)
  const [attaching, setAttaching] = useState<{ sessionId: number; code: string; tableIds: number[]; reason: keyof typeof reasons; note: string } | null>(null)
  const [merging, setMerging] = useState<{ sessionId: number; code: string; otherTableId: number; otherSessionId: number; preview: MergePreview | null; confirmed: boolean } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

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
      // Thông tin phụ: lỗi quyền hay mạng thì ô bàn chỉ thiếu số khách, món chờ, không chặn sơ đồ.
      const [info, lines] = await Promise.allSettled([
        api<BusyInfo[]>('/checkout/sessions'),
        api<ReadyLine[]>('/ready-lines'),
      ])
      setBusyInfo(info.status === 'fulfilled' ? info.value : [])
      setReady(lines.status === 'fulfilled' ? lines.value : [])
    }).catch((e: Error) => setError(e.message))
  }, [])
  // Backend chưa phát sự kiện khi bàn đổi trạng thái nên tải lại mỗi 15 giây, như danh sách thu ngân (PaymentPage).
  useEffect(() => {
    void load()
    const timer = setInterval(() => void load(), 15_000)
    return () => clearInterval(timer)
  }, [load])
  useRealtimeEvent('reconnected', useCallback(() => { void load() }, [load]))

  async function run(path: string, body: unknown) {
    setBusy(true)
    setError('')
    try {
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
    const { sessionId, tableIds, reason, note } = attaching
    if (await run(`/sessions/${sessionId}/attach-tables`, { tableIds, reason, note: note || undefined })) setAttaching(null)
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
    if (await run(`/sessions/${merging.sessionId}/merge`, { mergeSessionId: merging.otherSessionId, customersConfirmed: true })) setMerging(null)
  }

  const infoOf = (code: string) => busyInfo.find((s) => s.tables.includes(code))
  const mineOf = (id: number) => sessions.find((s) => s.tables.some((t) => t.id === id))
  const readyAt = (code: string) => ready.filter((l) => l.tables.some((t) => t.code === code)).reduce((n, l) => n + l.qtyReadyToServe, 0)
  const heldAt = (code: string) => held.find((h) => h.code === code)
  const sessionText: Record<string, string> = { AWAITING_PAYMENT: 'Chờ thanh toán', PAID: 'Đã thanh toán' }

  const free = areas.flatMap((a) => a.tables).filter((t) => t.status === 'AVAILABLE' && !heldAt(t.code))
  const visible = areas.map((area) => ({
    ...area,
    tables: area.tables.filter((t) => matchesTable(filter, area.name, t.code) && (!onlyFree || free.includes(t))),
  })).filter((area) => area.tables.length)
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
        <label className="inline"><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />Chỉ bàn trống</label>
      </div>
      <TableFilter value={filter} onChange={setFilter} areas={areas.map((a) => a.name)} />
      <div className="legend" aria-hidden="true">
        {(['AVAILABLE', 'OCCUPIED', 'NEEDS_CLEANING', 'OUT_OF_SERVICE'] as const).map((st) => (
          <span key={st}><i className={`swatch ${st}`} />{statusText[st]}</span>
        ))}
      </div>
      {areas.length > 0 && free.length === 0 && <p role="status">Không còn bàn phù hợp. Vui lòng báo khách chờ hoặc từ chối nhận khách.</p>}
      {!!areas.length && !visible.length && (
        <div className="row">
          <span role="status">Không có bàn khớp bộ lọc.</span>
          <button className="secondary" onClick={() => { setFilter(allTables); setOnlyFree(false) }}>Xóa bộ lọc</button>
        </div>
      )}
      {visible.map((area) => (
        <div key={area.id} className="area">
          <h3>{area.name}</h3>
          <div className="table-grid">
            {area.tables.map((t) => {
              const info = t.status === 'OCCUPIED' ? infoOf(t.code) : undefined
              const mine = t.status === 'OCCUPIED' ? mineOf(t.id) : undefined
              // mine có cả phiên Đã thanh toán (BR-B01); info (/checkout/sessions) có phiên của mọi người (BR-B07).
              const sid = mine?.id ?? info?.id
              const st = mine?.status ?? info?.status
              const waiting = t.status === 'OCCUPIED' ? readyAt(t.code) : 0
              const booked = t.status === 'AVAILABLE' ? heldAt(t.code) : undefined
              return (
                <button
                  key={t.id}
                  className={`table-tile ${t.status}${st && sessionText[st] ? ' pay' : ''}`}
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
                      : info ? `${info.guestCount} khách · ${minutesSince(info.openedAt)} phút`
                      : `${t.capacity} chỗ`}
                  </span>
                  {waiting > 0 && <span className="flag">{waiting} món chờ</span>}
                  {booked && (
                    <span className="flag">Đã đặt {new Date(booked.arrivalTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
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
          <span className="opener-title">Mở phiên {areas.flatMap((a) => a.tables).filter((t) => picked.includes(t.id)).map((t) => t.code).join(', ')}</span>
          <label>
            Số khách
            <input type="number" min={1} inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value)} />
          </label>
          <button disabled={busy || !guests} onClick={() => void open()}>Mở phiên</button>
          <button className="secondary" onClick={() => setPicked([])}>Bỏ chọn</button>
        </div>
      )}

      {active && (
        <div className="opener">
          <span className="opener-title">Bàn {active.code}</span>
          {onOpenSession && (
            <button disabled={busy} onClick={() => { const id = active.sessionId; setActive(null); onOpenSession(id) }}>Mở phiên</button>
          )}
          <button
            className="secondary"
            disabled={busy || free.length === 0}
            onClick={() => {
              setAttaching({ sessionId: active.sessionId, code: active.code, tableIds: [], reason: 'PARTY_GREW', note: '' })
              setMerging(null)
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
              setActive(null)
            }}
          >
            Gộp với phiên khác
          </button>
          <button className="secondary" onClick={() => setActive(null)}>Đóng</button>
        </div>
      )}

      {sessions.length > 0 && <h3>Phiên tôi phụ trách</h3>}
      {sessions.map((s) => (
        <div key={s.id} className="row session-row">
          <span>Phiên {s.id} · bàn {s.tables.map((t) => t.code).join(', ')} · {s.status === 'PAID' ? 'Đã thanh toán' : s.status === 'AWAITING_PAYMENT' ? 'Chờ thanh toán' : 'Đang phục vụ'}</span>
          <button className="secondary" disabled={busy} onClick={() => setMoving({ sessionId: s.id, from: s.tables[0]?.id ?? 0, to: '', reason: 'CUSTOMER_CHANGED_MIND', note: '' })}>
            Chuyển bàn
          </button>
          {s.status === 'PAID' && (
            <button disabled={busy} onClick={() => void run(`/sessions/${s.id}/close`, { guestsLeft: true })}>Khách đã rời, đóng phiên</button>
          )}
        </div>
      ))}

      {moving && (
        <div className="transfer">
          <h3>Chuyển bàn phiên {moving.sessionId}</h3>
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
            <button disabled={busy || !moving.to} onClick={() => void transfer()}>Chuyển</button>
            <button className="secondary" onClick={() => setMoving(null)}>Hủy</button>
          </div>
        </div>
      )}

      {attaching && (
        <div className="transfer">
          <h3>Ghép thêm bàn vào phiên bàn {attaching.code}</h3>
          {free.length === 0 && <p>Không còn bàn trống để ghép.</p>}
          {free.map((t) => (
            <label key={t.id}>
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
        <div className="transfer">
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
          <label>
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
