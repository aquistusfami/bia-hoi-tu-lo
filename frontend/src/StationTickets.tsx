import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import type { MenuItem } from './MenuAdmin'
import { useRealtimeEvent } from './realtime'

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

export function StationTickets({ station }: { station: 'KITCHEN' | 'BAR' }) {
  const [tickets, setTickets] = useState<TicketLine[]>([])
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [affectedLines, setAffectedLines] = useState<AvailabilityAffectedLine[]>([])
  const [affectedMenuName, setAffectedMenuName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<number | null>(null)

  // BR-B08: phản hồi cũ về muộn không được ghi đè danh sách phiếu mới.
  const ticketRequest = useRef({ sent: 0, displayed: 0 })
  const loadTickets = useCallback(() => {
    const requests = ticketRequest.current
    const request = ++requests.sent
    api<TicketLine[]>(`/stations/${station}/tickets`)
      .then((lines) => {
        if (request < requests.displayed) return
        requests.displayed = request
        setTickets(lines)
      })
      .catch((err) => { if (request === requests.sent) setError((err as Error).message) })
  }, [station])

  const loadAll = useCallback(() => {
    loadTickets()
    api<MenuItem[]>(`/menu?includeInactive=true&station=${station}`)
      .then(setMenu)
      .catch((err) => setError((err as Error).message))
  }, [loadTickets, station])

  useEffect(() => { loadAll() }, [loadAll])
  // Sự kiện đơn/phiếu chỉ tải lại danh sách phiếu; nối lại mạng hoặc đổi thực đơn mới tải cả hai.
  useRealtimeEvent('order.sent', loadTickets)
  useRealtimeEvent('line.status_changed', loadTickets)
  useRealtimeEvent('ticket.table_changed', loadTickets)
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

  async function update(lineId: number, action: 'START' | 'READY', qty?: number) {
    setBusy(lineId)
    setError('')
    try {
      await api(`/order-lines/${lineId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ action, qty }),
      })
      loadTickets()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  // Một phiếu cho một lượt gửi của một bàn (cùng orderId), giữ thứ tự cũ nhất trước như backend trả về.
  const byOrder = new Map<number, TicketLine[]>()
  for (const t of tickets) byOrder.set(t.orderId, [...(byOrder.get(t.orderId) ?? []), t])
  const orders = [...byOrder.values()]

  async function setAvailability(item: MenuItem) {
    setBusy(item.id)
    setError('')
    setAffectedLines([])
    setAffectedMenuName('')
    try {
      const r = await api<{ item: MenuItem; affectedLines: AvailabilityAffectedLine[] }>(`/menu-items/${item.id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ soldOut: !item.soldOut }),
      })
      setAffectedMenuName(r.item.name)
      setAffectedLines(r.item.soldOut ? r.affectedLines : [])
      loadAll()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section>
      <h2>{station === 'KITCHEN' ? 'Bếp' : 'Quầy bia'}</h2>
      {tickets.length === 0 && <p className="muted">Không có phiếu đang chờ. Order mới sẽ hiện ở đây ngay khi phục vụ gửi.</p>}
      <div className="tickets">
        {orders.map((lines) => {
          const late = lines.some((l) => l.isLate)
          return (
            <article className={`ticket${late ? ' late' : ''}`} key={lines[0].orderId}>
              <header>
                <span className="code">{lines[0].tableCodes.join(', ')}</span>
                <span className="age">{Math.max(...lines.map((l) => l.waitingMinutes))} phút{late ? ' · chậm' : ''}</span>
              </header>
              {lines.map((line) => (
                <div className="ticket-line" key={line.lineId}>
                  <span className="qty">{line.remainingToPrepare}</span>
                  <div className="what">
                    <strong>{line.menuItemName}</strong> <span className="muted">{line.saleUnitName}</span>
                    {line.qtyPrepared > 0 && <span className="muted"> · đã xong {line.qtyPrepared}/{line.effectiveQty}</span>}
                    {line.status === 'IN_PROGRESS' && <span className="doing"> · đang làm</span>}
                    {line.note && <p className="note">Ghi chú: {line.note}</p>}
                  </div>
                  <div className="acts">
                    {line.status === 'SENT' && (
                      <button className="secondary" disabled={busy === line.lineId} onClick={() => void update(line.lineId, 'START')}>Bắt đầu</button>
                    )}
                    {line.status !== 'READY' && (
                      <button className="ok" disabled={busy === line.lineId} onClick={() => void update(line.lineId, 'READY', line.remainingToPrepare)}>Xong</button>
                    )}
                  </div>
                </div>
              ))}
            </article>
          )
        })}
      </div>
      <div className="ticket">
        <h3>Tình trạng thực đơn</h3>
        {menu.map((item) => (
          <div className="row" key={item.id}>
            <span>{item.name} - <strong>{item.soldOut ? 'HẾT MÓN' : 'CÒN MÓN'}</strong></span>
            <button
              className="secondary"
              disabled={busy !== null}
              onClick={() => void setAvailability(item)}
            >
              {item.soldOut ? 'Báo có lại' : 'Báo hết'}
            </button>
          </div>
        ))}
      </div>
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
    </section>
  )
}
