import { ReadyLines, type ReadyLine } from './ReadyLines'
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from './api'
import { CancelPanel } from './Cancel'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'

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

interface ReadySession { sessionId: number; tables: string[]; lines: ReadyLine[] }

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
function groupBySession(lines: ReadyLine[]): ReadySession[] {
  const map = new Map<number, ReadySession>()
  for (const l of lines) {
    const s = map.get(l.sessionId)
    if (s) s.lines.push(l)
    else map.set(l.sessionId, { sessionId: l.sessionId, tables: l.tables.map((t) => t.code), lines: [l] })
  }
  return [...map.values()]
}

/**
 * Khối phục vụ món của một phiên (ServePanel). Mở theo sessionId.
 * Nghe phòng session:{id}: máy khác phục vụ (line.served) hoặc bếp/quầy báo xong (line.ready) thì tải lại.
 * Đổi phiên thì truyền key={sessionId} để làm mới trạng thái của khối.
 */
export function ServePanel({ sessionId, title, onClose, soldOutLineId, showIssues }: {
  showIssues?: boolean
  sessionId: number
  soldOutLineId?: number
  title?: string
  onClose?: () => void
}) {
  const [lines, setLines] = useState<ServeLine[] | null>(null)
  const [qty, setQty] = useState<Record<string, string>>({}) // khóa lineId:version, phiên bản mới thì về mặc định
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
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('reconnected', reload)

  const key = (l: ServeLine) => `${l.lineId}:${l.version}`
  const qtyOf = (l: ServeLine) => qty[key(l)] ?? String(l.qtyServable)

  async function serve(e: FormEvent<HTMLFormElement>, line: ServeLine) {
    e.preventDefault()
    setError('')
    setNotice('')
    const quantity = Number(qtyOf(line))
    // A2: kiểm sơ bộ ở giao diện; backend kiểm lại (BR-C01).
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > line.qtyServable) {
      setError(`Số lượng phục vụ phải là số nguyên từ 1 đến ${line.qtyServable}`)
      return
    }
    setBusyLine(line.lineId)
    try {
      await api(`/order-lines/${line.lineId}/serve`, {
        method: 'POST',
        body: JSON.stringify({ quantity, version: line.version }),
      })
      setNotice(`Đã phục vụ ${quantity} × ${line.menuItemName} (${line.saleUnitName})`)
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
        <form key={l.lineId} className="serve-line" onSubmit={(e) => serve(e, l)}>
          <div>
            <strong>{l.menuItemName}</strong> ({l.saleUnitName})
            <div className="muted">
              {statusLabel[l.status]} · gọi {l.qtyOrdered - l.qtyCancelled} · đã làm {l.qtyPrepared} · đã phục vụ {l.qtyServed}
            </div>
            <div>Còn phục vụ được: <strong>{l.qtyServable}</strong></div>
          </div>
          <input
            aria-label={`Số lượng phục vụ ${l.menuItemName}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={l.qtyServable}
            step={1}
            value={qtyOf(l)}
            onChange={(e) => setQty({ ...qty, [key(l)]: e.target.value })}
            disabled={closed || needShift}
          />
          <button disabled={busyLine !== null || closed || needShift}>
            {busyLine === l.lineId ? 'Đang ghi…' : 'Phục vụ'}
          </button>
        </form>
      ))}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {needShift && <button type="button" onClick={() => window.location.reload()}>Tải lại trang</button>}
      {!closed && !needShift && (
        <details className="disclosure incidents" open={showIssues || !!soldOutLineId}>
          <summary>Đổi, hủy món hoặc miễn tiền</summary>
          <CancelPanel sessionId={sessionId} onChanged={reload} soldOutLineId={soldOutLineId} />
        </details>
      )}
    </section>
  )
}

/**
 * Màn phục vụ: chọn phiên có món sẵn sàng (GET /ready-lines), mở ServePanel của phiên đó.
 * line.ready phát vào user:{người phụ trách phiên} và area:{khu vực của bàn} (dispatch.service.ts), gateway không tự cho
 * vào phòng khu vực nên màn này đăng ký area:{id} theo khu vực của ca; rớt mạng thì tải lại khi reconnected.
 */
export function ServeScreen({ areaIds }: { areaIds: number[] }) {
  const [sessions, setSessions] = useState<ReadySession[] | null>(null)
  const [selected, setSelected] = useState<ReadySession | null>(null)
  const [open, setOpen] = useState<OpenSession[]>([])
  const [error, setError] = useState('')
  const [soldOut, setSoldOut] = useState<SoldOutLine[]>([])
  const [soldOutLineId, setSoldOutLineId] = useState<number>()

  const latest = useRef(0)
  const load = useCallback(() => {
    const request = ++latest.current
    // Gộp hai lời gọi để lỗi của lời này không bị lời kia xóa mất.
    return Promise.all([api<OpenSession[]>('/sessions/open'), api<ReadyLine[]>('/ready-lines')])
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
  useRealtimeEvent('line.served', reload)
  useRealtimeEvent('cancel.updated', reload)
  useRealtimeEvent('reconnected', reload)
  const addSoldOut = useCallback((e: SoldOutLine) => {
    setSoldOut((list) => [...list.filter((x) => x.lineId !== e.lineId), e])
  }, [])
  useRealtimeEvent('menu.sold_out_impacted', addSoldOut)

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
          showIssues={!selected.lines.length}
          soldOutLineId={soldOutLineId}
          onClose={() => { setSelected(null); setSoldOutLineId(undefined) }}
        />
      </>
    )

  const others = open.filter((o) => !sessions?.some((s) => s.sessionId === o.id))

  return (
    <section aria-label="Món sẵn sàng">
      <div className="row">
        <h2>Phục vụ món</h2>
        <button type="button" className="secondary" onClick={reload}>Tải lại</button>
      </div>
      {soldOutAlerts}
      {sessions === null && !error && <p>Đang tải…</p>}
      {sessions?.length === 0 && <p>Chưa có món sẵn sàng chờ mang ra.</p>}
      {sessions?.map((s) => (
        <button key={s.sessionId} type="button" className="secondary pick" onClick={() => setSelected(s)}>
          <strong>{tableLabel(s.tables)} · {s.lines.reduce((sum, l) => sum + l.qtyReadyToServe, 0)} phần sẵn sàng</strong>
          <ReadyLines lines={s.lines} />
        </button>
      ))}
      {others.length > 0 && <h3>Bàn khác · Đổi, hủy món hoặc miễn tiền</h3>}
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
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
