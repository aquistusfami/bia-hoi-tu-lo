import type { ReadyLine } from './ReadyLines'
import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from './api'
import { CancelPanel } from './Cancel'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'
import { Stepper } from './Stepper'

// UC-C01 Phục vụ món (NV06). Thiết kế: docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 3.1 (ServePanel), 4.1.
// API: backend/src/session/serve.controller.ts; chọn phiên qua GET /ready-lines (UC-B04).

/** Dòng chờ phục vụ, khớp ServeLineView ở backend/src/session/serve.service.ts. */
interface ServeLine {
  lineId: number
  orderId: number
  menuItemName: string
  saleUnitName: string
  status: 'SENT' | 'IN_PROGRESS' | 'READY'
  qtyOrdered: number
  qtyPrepared: number
  qtyServed: number
  qtyCancelled: number
  qtyServable: number
  version: number
}

/** GET /ready-lines còn trả giờ bếp/quầy báo xong, ghi chú và các số lượng của dòng. */
interface ReadyItem extends ReadyLine {
  qtyOrdered: number
  qtyCancelled: number
  qtyServed: number
  readyAt: string | null
  note: string | null
}

interface ReadySession { sessionId: number; tables: string[]; lines: ReadyItem[] }

/** Sự kiện menu.sold_out_impacted (dispatch.service.ts): một dòng đã gửi chưa làm của món vừa hết (BR-B10). */
interface SoldOutLine {
  lineId: number
  sessionId: number
  menuItemName: string
  saleUnitName: string
  tableCodes: string[]
  qtyEffective: number
}

/** Một phiên của GET /sessions/open. */
interface OpenSession { id: number; tables: { code: string }[] }

const statusLabel: Record<ServeLine['status'], string> = { SENT: 'Đã gửi', IN_PROGRESS: 'Đang làm', READY: 'Sẵn sàng' }

const tableLabel = (tables: string[]) => (tables.length ? `Bàn ${tables.join(', ')}` : 'Bàn ?')

// Gom dòng sẵn sàng theo phiên, giữ thứ tự sẵn sàng sớm nhất trước (backend đã sắp theo readyAt).
// qtyReadyToServe chưa trừ phần hủy sau khi làm xong, nên chặn thêm theo số còn hiệu lực (BR-C01).
function groupBySession(items: ReadyItem[]): ReadySession[] {
  const map = new Map<number, ReadySession>()
  const lines = items
    .map((l) => ({ ...l, qtyReadyToServe: Math.min(l.qtyReadyToServe, l.qtyOrdered - l.qtyCancelled - l.qtyServed) }))
    .filter((l) => l.qtyReadyToServe > 0)
  for (const l of lines) {
    const s = map.get(l.sessionId)
    if (s) s.lines.push(l)
    else map.set(l.sessionId, { sessionId: l.sessionId, tables: l.tables.map((t) => t.code), lines: [l] })
  }
  return [...map.values()]
}

/** Số phút món chờ lâu nhất của bàn. */
function waitingMinutes(lines: ReadyItem[]): number | null {
  const times = lines.flatMap((l) => (l.readyAt ? [new Date(l.readyAt).getTime()] : []))
  return times.length ? Math.max(0, Math.floor((Date.now() - Math.min(...times)) / 60_000)) : null
}

/** Một món chờ mang: chọn số bằng nút − / +, mặc định là toàn bộ phần đang chờ (BR-C01). */
function ServeRow({ name, table, unit, max, detail, busy, disabled, onServe }: {
  name: string
  table?: string // tên bàn khi màn có nhiều bàn, để nút không trùng tên
  unit: string
  max: number
  detail?: string
  busy: boolean
  disabled: boolean
  onServe: (quantity: number) => Promise<boolean> // true: đã ghi
}) {
  // Chưa chỉnh thì theo số đang chờ; đã chỉnh thì giữ nguyên khi bếp/quầy báo xong thêm hoặc máy khác vừa mang.
  const [picked, setPicked] = useState<number | null>(null)
  const quantity = Math.min(picked ?? max, max)
  const label = table ? `${name}, ${table}` : name
  return (
    <form className="serve-line" onSubmit={(e) => { e.preventDefault(); void onServe(quantity).then((ok) => { if (ok) setPicked(null) }) }}>
      <div>
        <strong>{max} × {name}</strong> ({unit})
        {detail && <div className="muted">{detail}</div>}
      </div>
      {max > 1 && <Stepper label={`Số lượng ${label}`} value={quantity} min={1} max={max} disabled={disabled} onChange={setPicked} />}
      <button aria-label={`Đã mang ${quantity} ${label}`} disabled={disabled}>{busy ? 'Đang ghi…' : `Đã mang ${quantity}`}</button>
    </form>
  )
}

/**
 * Khối phục vụ món của một phiên (ServePanel). Mở theo sessionId.
 * Nghe phòng session:{id}: máy khác phục vụ (line.served) hoặc bếp/quầy báo xong (line.ready) thì tải lại.
 * Đổi phiên thì truyền key={sessionId} để làm mới trạng thái của khối.
 */
export function ServePanel({ sessionId, title, onClose, soldOutLineId }: {
  sessionId: number
  soldOutLineId?: number
  title?: string
  onClose?: () => void
}) {
  const [lines, setLines] = useState<ServeLine[] | null>(null)
  const [busyLine, setBusyLine] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [needShift, setNeedShift] = useState(false)
  const [closed, setClosed] = useState(false)

  const latest = useRef(0)
  const load = useCallback(() => {
    const request = ++latest.current
    return api<ServeLine[]>(`/sessions/${sessionId}/serve-lines`)
      .then((r) => { if (request === latest.current) setLines(r) })
      .catch((e: Error) => { if (request === latest.current) setError(e.message) })
  }, [sessionId])

  useEffect(() => { load() }, [load])

  useRealtimeRooms([`session:${sessionId}`])
  const reload = useCallback(() => { load() }, [load])
  useRealtimeEvent('line.served', reload)
  useRealtimeEvent('line.ready', reload)
  useRealtimeEvent('line.ready_undone', reload)
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('reconnected', reload)

  async function serve(line: ServeLine, quantity: number) {
    let ok = false
    setError('')
    setNotice('')
    setBusyLine(line.lineId)
    try {
      await api(`/order-lines/${line.lineId}/serve`, {
        method: 'POST',
        body: JSON.stringify({ quantity, version: line.version }),
      })
      ok = true
      setNotice(`Đã mang ${quantity} × ${line.menuItemName} (${line.saleUnitName})`)
      await load()
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0
      const code = err instanceof ApiError ? err.code : undefined
      if (code === 'LINE_CHANGED') {
        // A5: máy khác vừa sửa dòng này.
        setError('Dòng món vừa thay đổi, đã tải lại danh sách. Kiểm tra rồi phục vụ lại.')
        await load()
      } else if (code === 'SESSION_NOT_OPEN') {
        setClosed(true)
        setError((err as Error).message)
      } else if (status === 403) {
        // BR-F01: ca đã kết thúc (ví dụ ở tab khác) hoặc vai trò không được phục vụ.
        setNeedShift(true)
        setError(`${(err as Error).message}. Tải lại trang để nhận ca.`)
      } else {
        setError((err as Error).message)
        if (status === 404) await load()
      }
    } finally {
      setBusyLine(null)
    }
    return ok
  }

  return (
    <section aria-label="Phục vụ món">
      <div className="row">
        <h2>{title ?? `Phiên ${sessionId}`}</h2>
        {onClose && <button type="button" className="secondary" onClick={onClose}>Đóng</button>}
      </div>
      {lines === null && !error && <p>Đang tải…</p>}
      {lines?.length === 0 && <p>Không còn món chờ phục vụ.</p>}
      {lines?.map((l) => (
        <ServeRow
          key={l.lineId}
          name={l.menuItemName}
          unit={l.saleUnitName}
          max={l.qtyServable}
          detail={`${statusLabel[l.status]} · gọi ${l.qtyOrdered - l.qtyCancelled} · đã làm ${l.qtyPrepared} · đã mang ${l.qtyServed}`}
          busy={busyLine === l.lineId}
          disabled={busyLine !== null || closed || needShift}
          onServe={(quantity) => serve(l, quantity)}
        />
      ))}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {needShift && <button type="button" onClick={() => window.location.reload()}>Tải lại trang</button>}
      {!closed && !needShift && (
        <details className="disclosure incidents" open>
          <summary>Đổi, hủy món hoặc miễn tiền</summary>
          <CancelPanel sessionId={sessionId} onChanged={reload} soldOutLineId={soldOutLineId} />
        </details>
      )}
    </section>
  )
}

/**
 * Màn phục vụ: món sẵn sàng gom theo bàn (GET /ready-lines), ghi đã mang ngay trên thẻ của bàn.
 * ServePanel mở khi cần đổi, hủy món hoặc phục vụ bàn khác.
 * line.ready phát vào user:{người phụ trách phiên} và area:{khu vực của bàn} (dispatch.service.ts), gateway không tự cho
 * vào phòng khu vực nên màn này đăng ký area:{id} theo khu vực của ca; rớt mạng thì tải lại khi reconnected.
 */
export function ServeScreen({ areaIds, onDetail }: { areaIds: number[]; onDetail?: (open: boolean) => void }) {
  const [sessions, setSessions] = useState<ReadySession[] | null>(null)
  const [selected, setSelected] = useState<ReadySession | null>(null)
  const [open, setOpen] = useState<OpenSession[]>([])
  const [error, setError] = useState('')
  const [soldOut, setSoldOut] = useState<SoldOutLine[]>([])
  const [soldOutLineId, setSoldOutLineId] = useState<number>()
  const [busyLine, setBusyLine] = useState<number | null>(null)
  const [notice, setNotice] = useState('')
  const [serveError, setServeError] = useState('')
  const [needShift, setNeedShift] = useState(false)

  // Đang mở chi tiết một bàn thì không thấy danh sách, App vẫn phải báo món xong của bàn khác (BR-B09).
  useEffect(() => {
    onDetail?.(!!selected)
    return () => onDetail?.(false)
  }, [selected, onDetail])

  const latest = useRef(0)
  const load = useCallback(() => {
    const request = ++latest.current
    // Gộp hai lời gọi để lỗi của lời này không bị lời kia xóa mất.
    return Promise.all([api<OpenSession[]>('/sessions/open'), api<ReadyItem[]>('/ready-lines')])
      .then(([o, r]) => {
        if (request !== latest.current) return
        setOpen(o)
        setSessions(groupBySession(r))
        setError('')
      })
      .catch((e: Error) => { if (request === latest.current) setError(e.message) })
  }, [])

  useEffect(() => {
    if (selected) return
    void load()
    const timer = window.setInterval(load, 15000)
    return () => window.clearInterval(timer)
  }, [load, selected])
  // BR-C01: line.served chỉ phát vào phòng phiên. Khi mở chi tiết, ServePanel tự đăng ký.
  useRealtimeRooms([
    ...areaIds.map((id) => `area:${id}`),
    ...(selected ? [] : sessions ?? []).map((s) => `session:${s.sessionId}`),
  ])
  const reload = useCallback(() => { if (!selected) void load() }, [load, selected])
  useRealtimeEvent('line.ready', reload)
  useRealtimeEvent('line.ready_undone', reload)
  useRealtimeEvent('line.served', reload)
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('reconnected', reload)
  const addSoldOut = useCallback((e: SoldOutLine) => {
    setSoldOut((list) => [...list.filter((x) => x.lineId !== e.lineId), e])
  }, [])
  useRealtimeEvent('menu.sold_out_impacted', addSoldOut)

  async function serve(s: ReadySession, item: ReadyItem, quantity: number) {
    let ok = false
    setNotice('')
    setServeError('')
    setBusyLine(item.id)
    try {
      // BR-C01, UC-C01 A5: gửi version đang hiện trên máy này; máy khác vừa ghi hoặc món vừa bị hủy thì máy chủ từ chối.
      await api(`/order-lines/${item.id}/serve`, { method: 'POST', body: JSON.stringify({ quantity, version: item.version }) })
      ok = true
      setNotice(`Đã mang ${quantity} × ${item.menuItemName} (${item.saleUnitName}) ra ${tableLabel(s.tables)}`)
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined
      const status = err instanceof ApiError ? err.status : 0
      if (status === 403) setNeedShift(true) // BR-F01
      setServeError(code === 'LINE_CHANGED'
        ? `${item.menuItemName} của ${tableLabel(s.tables)} vừa thay đổi, đã tải lại danh sách. Kiểm tra rồi ghi lại.`
        : status === 403 ? `${(err as Error).message}. Tải lại trang để nhận ca.` : (err as Error).message)
    }
    await load()
    setBusyLine(null)
    return ok
  }

  const dropSoldOut = (lineId: number) => setSoldOut((list) => list.filter((x) => x.lineId !== lineId))
  // A6, BR-B10, BR-C03: báo khách rồi hủy với lý do "Hết món" hoặc đổi món.
  const soldOutAlerts = soldOut.length > 0 && (
    <section aria-label="Món vừa hết" role="alert">
      <h3>Món vừa hết, cần báo khách</h3>
      {soldOut.map((a) => (
        <div key={a.lineId} className="return-line">
          <div>
            <strong>{tableLabel(a.tableCodes)}</strong>: {a.qtyEffective} × {a.menuItemName} ({a.saleUnitName})
          </div>
          <div className="row">
            <button type="button" onClick={() => {
              setSoldOutLineId(a.lineId)
              setSelected({ sessionId: a.sessionId, tables: a.tableCodes, lines: [] })
              dropSoldOut(a.lineId)
            }}>Xử lý</button>
            <button type="button" className="secondary" onClick={() => dropSoldOut(a.lineId)}>Đã biết</button>
          </div>
        </div>
      ))}
    </section>
  )

  if (selected)
    return (
      <>
        {soldOutAlerts}
        <ServePanel
          key={`${selected.sessionId}:${soldOutLineId ?? ''}`}
          sessionId={selected.sessionId}
          title={tableLabel(selected.tables)}
          soldOutLineId={soldOutLineId}
          onClose={() => { setSelected(null); setSoldOutLineId(undefined) }}
        />
      </>
    )

  const others = open.filter((o) => !sessions?.some((s) => s.sessionId === o.id))

  return (
    <section aria-label="Món sẵn sàng">
      <div className="row">
        <h2>Mang ra bàn</h2>
        <button type="button" className="secondary" onClick={reload}>Tải lại</button>
      </div>
      {soldOutAlerts}
      {notice && <p className="notice" role="status">{notice}</p>}
      {serveError && <p className="error" role="alert">{serveError}</p>}
      {needShift && <button type="button" onClick={() => window.location.reload()}>Tải lại trang</button>}
      {sessions === null && !error && <p>Đang tải…</p>}
      {sessions?.length === 0 && <p>Chưa có món chờ mang ra. Bếp hoặc quầy bia báo xong là món hiện ở đây.</p>}
      <div className="ready-cards">
        {sessions?.map((s) => {
          const minutes = waitingMinutes(s.lines)
          return (
            <article key={s.sessionId} className="ready-card">
              <header>
                <h3>{tableLabel(s.tables)}</h3>
                <span> · {s.lines.reduce((sum, l) => sum + l.qtyReadyToServe, 0)} phần sẵn sàng</span>
                {minutes !== null && <span className="wait">chờ {minutes} phút</span>}
              </header>
              {s.lines.map((l) => (
                <ServeRow
                  key={l.id}
                  name={l.menuItemName}
                  table={tableLabel(s.tables)}
                  unit={l.saleUnitName}
                  max={l.qtyReadyToServe}
                  detail={l.note ? `Ghi chú: ${l.note}` : undefined}
                  busy={busyLine === l.id}
                  disabled={busyLine !== null || needShift}
                  onServe={(quantity) => serve(s, l, quantity)}
                />
              ))}
              <button type="button" className="secondary" onClick={() => setSelected(s)}>Đổi, hủy món</button>
            </article>
          )
        })}
      </div>
      {others.length > 0 && <h3>Bàn khác · Đổi, hủy món hoặc miễn tiền</h3>}
      {others.length > 0 && <div className="row">
        {others.map((s) => (
          <button
            key={s.id}
            type="button"
            className="secondary pick"
            onClick={() => setSelected({ sessionId: s.id, tables: s.tables.map((t) => t.code), lines: [] })}
          >
            {tableLabel(s.tables.map((t) => t.code))}
          </button>
        ))}
      </div>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
