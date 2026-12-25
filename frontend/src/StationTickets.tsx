import { useCallback, useEffect, useRef, useState } from 'react'
import { fold } from './search'
import { api } from './api'
import type { MenuItem } from './MenuAdmin'
import { signal, useSoundBlocked } from './ready-alert'
import { useRealtimeEvent } from './realtime'
import { Stepper } from './Stepper'

interface AvailabilityAffectedLine {
  lineId: number
  orderId: number
  sessionId: number
  assignedStaffId: number
  areaIds: number[]
  tableCodes: string[]
  qtyEffective: number
  saleUnitName: string
}

interface TicketLine {
  lineId: number
  orderId: number
  sessionId: number
  tableCodes: string[]
  menuItemName: string
  saleUnitName: string
  qtyOrdered: number
  qtyPrepared: number
  remainingToPrepare: number
  effectiveQty: number
  status: 'SENT' | 'IN_PROGRESS' | 'READY'
  sentAt: string
  waitingMinutes: number
  isLate: boolean
  note: string | null
}

interface StationReadyLine {
  lineId: number
  tableCodes: string[]
  menuItemName: string
  saleUnitName: string
  note: string | null
  undoableQty: number
  qtyPrepared: number
  readyAt: string | null
}

// Các bàn cùng gọi một món, cùng tình trạng, cùng ghi chú: làm chung một mẻ.
interface Batch { key: string; status: TicketLine['status']; note: string | null; lines: TicketLine[] }

const total = (lines: TicketLine[]) => lines.reduce((n, l) => n + l.remainingToPrepare, 0)

/** Gộp dòng món thành thẻ theo món, giữ thứ tự gửi trước đứng trước như backend trả về (BR-B08). */
function byDish(tickets: TicketLine[]) {
  const dishes = new Map<string, { name: string; unit: string; batches: Map<string, Batch> }>()
  for (const line of tickets) {
    const id = `${line.menuItemName}|${line.saleUnitName}`
    const dish = dishes.get(id) ?? { name: line.menuItemName, unit: line.saleUnitName, batches: new Map<string, Batch>() }
    const key = `${line.status}|${line.note ?? ''}`
    const batch = dish.batches.get(key) ?? { key, status: line.status, note: line.note, lines: [] }
    batch.lines.push(line)
    dish.batches.set(key, batch)
    dishes.set(id, dish)
  }
  return [...dishes].map(([id, { name, unit, batches }]) => {
    const list = [...batches.values()]
    const lines = list.flatMap((b) => b.lines)
    return {
      id, name, unit, batches: list,
      todo: total(lines.filter((l) => l.status === 'SENT')), // phần đang làm tách riêng để không làm thừa
      doing: total(lines.filter((l) => l.status !== 'SENT')),
      late: lines.some((l) => l.isLate),
      waiting: Math.max(...lines.map((l) => l.waitingMinutes)),
    }
  })
}

// BR-B08: số báo xong là phần vừa làm thêm, không phải số cộng dồn.
// Bếp: món chưa bắt đầu thì "Bắt đầu" là nút chính; "Xong ngay" phải chạm hai lần để tránh báo nhầm cho phục vụ.
function BatchActions({ batch, name, station, disabled, update }: {
  batch: Batch
  name: string
  station: 'KITCHEN' | 'BAR'
  disabled: boolean
  update: (lines: TicketLine[], action: 'START' | 'READY', qty: number) => Promise<void>
}) {
  const remaining = total(batch.lines)
  const [picked, setPicked] = useState<number | null>(null) // null: cả mẻ
  const qty = Math.min(picked ?? remaining, remaining)
  // Xác nhận chỉ đúng cho mẻ đang thấy: bàn khác gọi thêm hoặc hủy thì phải chạm lại từ đầu.
  const content = batch.lines.map((l) => `${l.lineId}:${l.remainingToPrepare}`).join()
  const [askingFor, setAskingFor] = useState('')
  const asking = askingFor === content
  if (askingFor && !asking) setAskingFor('') // bỏ hẳn, kẻo mẻ quay về như cũ thì xác nhận cũ sống lại
  const waiting = batch.status === 'SENT'
  const careful = station === 'KITCHEN' && waiting
  useEffect(() => {
    if (!asking) return
    const timer = window.setTimeout(() => setAskingFor(''), 5000)
    return () => window.clearTimeout(timer)
  }, [asking])
  // Mẻ vừa đổi thì số trên nút đổi ngay dưới ngón tay: bỏ qua cú chạm trong nửa giây đó để tránh báo nhầm.
  // Mẻ mới hiện cũng tính, để chạm đúp không ăn sang mẻ sau.
  const changedAt = useRef(0)
  useEffect(() => { changedAt.current = Date.now() }, [content])
  const send = (action: 'START' | 'READY', n: number) => {
    if (Date.now() - changedAt.current < 500) return
    setAskingFor('')
    void update(batch.lines, action, n).then(() => setPicked(null))
  }
  return (
    <form className="acts" onSubmit={(e) => {
      e.preventDefault()
      if (careful && !asking) return setAskingFor(content)
      send('READY', qty)
    }}>
      {waiting && (
        <button type="button" className={careful ? 'start' : 'secondary'} disabled={disabled} onClick={() => send('START', remaining)}>Bắt đầu{remaining > 1 ? ` ${remaining}` : ''}</button>
      )}
      {remaining > 1 && <Stepper label={`Số vừa làm xong ${name}`} value={qty} min={1} max={remaining} disabled={disabled} onChange={(n) => { setAskingFor(''); setPicked(n) }} />}
      <button className={careful && !asking ? 'secondary' : 'ok'} disabled={disabled}>
        {asking ? `Chạm lại: xong ${qty}` : qty < remaining ? `Xong ${qty}/${remaining}` : `${waiting ? 'Xong ngay' : 'Xong'}${remaining > 1 ? ` ${qty}` : ''}`}
      </button>
    </form>
  )
}

function ReadyUndoRow({ line, disabled, onUndo }: {
  line: StationReadyLine
  disabled: boolean
  onUndo: (line: StationReadyLine, qty: number) => Promise<void>
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const qty = Math.min(picked ?? line.undoableQty, line.undoableQty)
  return (
    <div className="ticket-line">
      <div>
        <strong>{line.menuItemName}</strong> · Bàn {line.tableCodes.join(', ')} · {line.undoableQty} {line.saleUnitName}
        {line.note && <p className="note">Ghi chú: {line.note}</p>}
      </div>
      <form className="acts" onSubmit={(e) => {
        e.preventDefault()
        void onUndo(line, qty).then(() => setPicked(null))
      }}>
        {line.undoableQty > 1 && (
          <Stepper label={`Số chưa xong ${line.menuItemName}`} value={qty} min={1} max={line.undoableQty} disabled={disabled} onChange={setPicked} />
        )}
        <button className="secondary" disabled={disabled}>Chưa xong{qty > 1 ? ` ${qty}` : ''}</button>
      </form>
    </div>
  )
}

export function StationTickets({ station }: { station: 'KITCHEN' | 'BAR' }) {
  const [tickets, setTickets] = useState<TicketLine[] | null>(null) // null: chưa tải được lần nào
  const [readyLines, setReadyLines] = useState<StationReadyLine[]>([])
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [affectedLines, setAffectedLines] = useState<AvailabilityAffectedLine[]>([])
  const [affectedMenuName, setAffectedMenuName] = useState('')
  const [error, setError] = useState('')
  const [menuError, setMenuError] = useState('') // riêng, kẻo phiếu tải xong thì xóa mất
  const [actionError, setActionError] = useState('') // riêng, kẻo phiếu tải lại xong thì xóa mất
  const [busy, setBusy] = useState(false)
  const soundBlocked = useSoundBlocked()

  // BR-B08: phản hồi cũ về muộn không được ghi đè danh sách phiếu mới.
  const ticketRequest = useRef({ sent: 0, displayed: 0 })
  // NV21 BR-B08: ghi nhớ lineId đã thấy ở trạm hiện tại để chỉ báo chuông khi có dòng SENT mới (lần tải đầu im lặng).
  const seenLines = useRef({ station, ids: null as Set<number> | null })
  const loadTickets = useCallback(() => {
    const requests = ticketRequest.current
    const request = ++requests.sent
    return api<TicketLine[]>(`/stations/${station}/tickets`)
      .then((lines) => {
        if (request < requests.displayed) return
        requests.displayed = request
        setTickets(lines)
        const seen = seenLines.current
        if (seen.station !== station) {
          seen.station = station
          seen.ids = null
        }
        if (seen.ids === null) {
          seen.ids = new Set(lines.map((l) => l.lineId))
        } else {
          const hasNewSent = lines.some((l) => l.status === 'SENT' && !seen.ids!.has(l.lineId))
          for (const l of lines) seen.ids.add(l.lineId)
          if (hasNewSent) signal()
        }
        if (request === requests.sent) setError('')
      })
      .catch((err) => { if (request === requests.sent) setError((err as Error).message) })
  }, [station])

  const readyRequest = useRef({ sent: 0, displayed: 0 })
  const loadReady = useCallback(() => {
    const requests = readyRequest.current
    const request = ++requests.sent
    return api<StationReadyLine[]>(`/stations/${station}/ready-lines`)
      .then((lines) => {
        if (request < requests.displayed) return
        requests.displayed = request
        setReadyLines(lines)
      })
      .catch(() => {}) // lỗi tải danh sách vừa báo xong không che danh sách phiếu đang làm
  }, [station])

  const loadQueue = useCallback(() => Promise.all([loadTickets(), loadReady()]), [loadTickets, loadReady])

  const loadAll = useCallback(() => {
    void loadQueue()
    api<MenuItem[]>(`/menu?includeInactive=true&station=${station}`)
      .then((items) => { setMenu(items); setMenuError('') })
      .catch((err) => setMenuError(`Chưa tải được thực đơn: ${(err as Error).message}`))
  }, [loadQueue, station])

  useEffect(() => { loadAll() }, [loadAll])
  // Số phút chờ và dấu chậm do máy chủ tính (BR-G10): tải lại đều để bếp vắng thao tác vẫn thấy số mới.
  useEffect(() => {
    const timer = window.setInterval(() => void loadQueue(), 30_000)
    return () => window.clearInterval(timer)
  }, [loadQueue])
  // Sự kiện đơn/phiếu chỉ tải lại danh sách phiếu; nối lại mạng hoặc đổi thực đơn mới tải cả hai.
  useRealtimeEvent('order.sent', loadQueue)
  useRealtimeEvent('line.status_changed', loadQueue)
  useRealtimeEvent('ticket.table_changed', loadQueue)
  useRealtimeEvent('cancel.updated', loadQueue) // BR-C04: hủy xong thì số cần làm phải giảm
  useRealtimeEvent('line.served', loadReady)
  useRealtimeEvent('menu.availability_changed', loadAll)
  useRealtimeEvent<{ menuItemName: string; lineId: number; tableCodes: string[]; qtyEffective: number; saleUnitName: string }>(
    'menu.sold_out_impacted',
    useCallback((payload) => {
      setAffectedMenuName(payload.menuItemName)
      setAffectedLines((current) => current.some((line) => line.lineId === payload.lineId)
        ? current
        : [...current, {
            lineId: payload.lineId,
            orderId: 0,
            sessionId: 0,
            assignedStaffId: 0,
            areaIds: [],
            tableCodes: payload.tableCodes,
            qtyEffective: payload.qtyEffective,
            saleUnitName: payload.saleUnitName,
          }])
    }, []),
  )
  useRealtimeEvent('reconnected', loadAll)

  // Báo xong một mẻ: bàn gửi trước nhận trước (BR-B08). Mỗi dòng món vẫn là một lần cập nhật riêng để phục vụ của từng bàn được báo (BR-B09).
  async function update(lines: TicketLine[], action: 'START' | 'READY', qty: number) {
    setBusy(true)
    setActionError('')
    try {
      let left = qty
      for (const line of lines) {
        const n = Math.min(left, line.remainingToPrepare)
        if (!n) break
        await api(`/order-lines/${line.lineId}/status`, {
          method: 'PATCH',
          body: JSON.stringify(action === 'READY' ? { action, qty: n } : { action }),
        })
        left -= n
      }
    } catch (err) {
      setActionError((err as Error).message)
    } finally {
      await loadQueue() // lỗi giữa mẻ thì các bàn đã báo vẫn được ghi: tải lại để thấy đúng phần còn
      setBusy(false)
    }
  }

  async function undoReady(line: StationReadyLine, qty: number) {
    setBusy(true)
    setActionError('')
    try {
      await api(`/order-lines/${line.lineId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'UNDO_READY', qty, qtyPrepared: line.qtyPrepared }),
      })
    } catch (err) {
      setActionError((err as Error).message)
    } finally {
      await loadQueue()
      setBusy(false)
    }
  }

  const dishes = byDish(tickets ?? [])
  const visibleMenu = menu.filter((item) => fold(item.name).includes(fold(query.trim()))).sort((a, b) => Number(b.soldOut) - Number(a.soldOut))
  const lateCount = dishes.filter((d) => d.late).length

  async function setAvailability(item: MenuItem) {
    setBusy(true)
    setActionError('')
    setAffectedLines([])
    setAffectedMenuName('')
    try {
      const r = await api<{ item: MenuItem; affectedLines: AvailabilityAffectedLine[] }>(`/menu-items/${item.id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ soldOut: !item.soldOut }),
      })
      setAffectedMenuName(r.item.soldOut ? r.item.name : '')
      setAffectedLines(r.item.soldOut ? r.affectedLines : [])
      loadAll()
    } catch (err) {
      setActionError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <div className="station-title">
        <h2>{station === 'KITCHEN' ? 'Bếp' : 'Quầy bia'} · {dishes.length} món đang chờ</h2>
        {lateCount > 0 && <strong>{lateCount} món chậm</strong>}
        {soundBlocked && <button type="button" className="secondary" onClick={signal}>Bật chuông</button>}
      </div>
      {readyLines.length > 0 && (
        <details className="disclosure">
          <summary>Vừa báo xong · {readyLines.length} món chưa mang ra</summary>
          <div className="undo-list">
            {readyLines.map((line) => (
              <ReadyUndoRow key={line.lineId} line={line} disabled={busy} onUndo={undoReady} />
            ))}
          </div>
        </details>
      )}
      <details className="disclosure stock">
        <summary>Tình trạng thực đơn · {menu.filter((item) => item.soldOut).length} món hết</summary>
        <input className="menu-search" type="search" aria-label="Tìm món tại trạm" placeholder="Tìm món để báo hết hoặc báo có lại"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="stock-list">
          {visibleMenu.map((item) => (
            <div className="stock-item" key={item.id}>
              <span>{item.name}{item.soldOut && <strong> · Hết món</strong>}</span>
              <button className="secondary" disabled={busy} onClick={() => void setAvailability(item)}>
                {item.soldOut ? 'Báo có lại' : 'Báo hết'}
              </button>
            </div>
          ))}
          {!visibleMenu.length && <p>Không tìm thấy món phù hợp.</p>}
        </div>
      </details>
      {(affectedMenuName || affectedLines.length > 0) && (
        <div className="ticket" role="status">
          <h3>Dòng món bị ảnh hưởng{affectedMenuName ? `: ${affectedMenuName}` : ''}</h3>
          {affectedLines.length === 0
            ? <p>Không có dòng món Đã gửi chưa làm nào đang bị ảnh hưởng.</p>
            : affectedLines.map((line) => (
                <div key={line.lineId}>
                  Bàn {line.tableCodes.join(', ')} - {line.qtyEffective} × {affectedMenuName || line.saleUnitName}
                </div>
              ))}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {actionError && <p className="error" role="alert">{actionError}</p>}
      {menuError && <p className="error" role="alert">{menuError}</p>}
      {tickets === null && !error && <p>Đang tải món…</p>}
      {tickets?.length === 0 && !error && <p className="muted">Không có món đang chờ. Order mới sẽ hiện ở đây ngay khi phục vụ gửi.</p>}
      <div className="tickets">
        {dishes.map((dish) => (
          <article className={`ticket${dish.late ? ' late' : ''}`} key={dish.id}>
            <header>
              <span className={`total${dish.todo ? '' : ' doing'}`}>{dish.todo || dish.doing}</span>
              <h3>{dish.name} <small>{dish.unit}</small></h3>
              <span className="age">{dish.waiting} phút{dish.late && <small>chậm</small>}</span>
            </header>
            {dish.batches.map((batch) => (
              <div className="ticket-line" key={batch.key}>
                <p className={batch.status === 'SENT' ? 'state' : 'state doing'}>{batch.status === 'SENT' ? 'Chưa làm' : 'Đang làm'} {total(batch.lines)}</p>
                {batch.note && <p className="note">Ghi chú: {batch.note}</p>}
                <ul>
                  {batch.lines.map((line) => (
                    <li key={line.lineId} className={line.isLate ? 'late' : undefined}>
                      <strong>Bàn {line.tableCodes.join(', ')}:</strong> {line.remainingToPrepare} {dish.unit}
                      {line.qtyPrepared > 0 && ` (đã xong ${line.qtyPrepared}/${line.effectiveQty})`} · {line.waitingMinutes} phút
                    </li>
                  ))}
                </ul>
                <BatchActions batch={batch} name={dish.name} station={station} disabled={busy} update={update} />
              </div>
            ))}
          </article>
        ))}
      </div>
    </section>
  )
}
