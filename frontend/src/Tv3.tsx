import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { api } from './api'
import { createIdempotencyKey, useRealtimeEvent } from './realtime'

interface OpenSession {
  id: number
  status: string
  tables: { id: number; code: string; areaId: number }[]
  qrToken: string
}

interface SaleUnit { id: number; name: string; price: number }
interface MenuItem {
  id: number
  name: string
  station: 'KITCHEN' | 'BAR'
  active: boolean
  soldOut: boolean
  quickServe: boolean
  taxGroupId: number
  saleUnits: SaleUnit[]
}

interface DraftLine {
  id: number
  status: string
  qtyOrdered: number
  note: string | null
  saleUnit: { id: number; name: string; price: number; menuItem: { name: string } }
}
interface SessionOrder {
  id: number
  sentAt: string | null
  requestKey: string
  lines: DraftLine[]
}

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

export function WaiterOrder() {
  const [sessions, setSessions] = useState<OpenSession[]>([])
  const [sessionId, setSessionId] = useState('')
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [orders, setOrders] = useState<SessionOrder[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const [open, items] = await Promise.all([
        api<OpenSession[]>('/sessions/open'),
        api<MenuItem[]>('/menu'),
      ])
      setSessions(open)
      setMenu(items)
    } catch (err) {
      setError((err as Error).message)
      const items = await api<MenuItem[]>('/menu').catch(() => [])
      setMenu(items)
      return
    }
  }, [])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    api<MenuItem[]>('/menu').then(setMenu).catch((err) => setError((err as Error).message))
  }, [])

  useEffect(() => {
    if (!sessionId) {
      setOrders([])
      return
    }
    api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      .then((r) => setOrders(r.orders))
      .catch((err) => setError((err as Error).message))
  }, [sessionId])

  useRealtimeEvent('reconnected', useCallback(() => { void load() }, [load]))
  useRealtimeEvent('menu.availability_changed', useCallback(() => { void load() }, [load]))
  const selectedSession = sessions.find((session) => String(session.id) === sessionId)

  async function addLine(saleUnitId: number) {
    if (!sessionId) return setError('Chọn phiên/bàn trước')
    setBusy(true)
    setError('')
    try {
      await api(`/sessions/${sessionId}/draft-lines`, {
        method: 'POST',
        body: JSON.stringify({ saleUnitId, qtyOrdered: 1 }),
      })
      const r = await api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      setOrders(r.orders)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function submitOrder() {
    if (!sessionId) return setError('Chọn phiên/bàn trước')
    if (!confirmed) return setError('Cần xác nhận đã đọc lại order cho khách')
    setBusy(true)
    setError('')
    try {
      await api(`/sessions/${sessionId}/orders/submit`, {
        method: 'POST',
        headers: { 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ confirmedReadBack: true }),
      })
      setConfirmed(false)
      const r = await api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      setOrders(r.orders)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function removeDraft(line: DraftLine) {
    try {
      await api(`/order-lines/${line.id}`, { method: 'DELETE' })
      const r = await api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      setOrders(r.orders)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const draftLines = orders.flatMap((o) => o.sentAt ? [] : o.lines)

  return (
    <section>
      <h2>Gọi món</h2>
      <label>
        Phiên / bàn
        <select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
          <option value="">Chọn bàn đang phục vụ</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>Bàn {s.tables.map((t) => t.code).join(', ')} - Phiên {s.id}</option>
          ))}
        </select>
      </label>
      {selectedSession && (
        <div className="qr-share">
          <strong>Khách theo dõi món (BR-B12)</strong>
          <QRCodeSVG value={`${window.location.origin}/qr/${encodeURIComponent(selectedSession.qrToken)}`} size={180} />
          <a href={`/qr/${encodeURIComponent(selectedSession.qrToken)}`} target="_blank" rel="noreferrer">
            Mở trang theo dõi
          </a>
        </div>
      )}
      <div className="row">
        {menu.filter((m) => m.active && !m.soldOut).map((item) => (
          <div className="menu-item" key={item.id}>
            <strong>{item.name}</strong>
            {item.saleUnits.map((unit) => (
              <button key={unit.id} className="secondary" disabled={busy} onClick={() => void addLine(unit.id)}>
                {unit.name} - {unit.price.toLocaleString('vi-VN')}đ
              </button>
            ))}
          </div>
        ))}
      </div>
      {draftLines.length > 0 && (
        <>
          <h3>Order chưa gửi</h3>
          <table>
            <tbody>
              {draftLines.map((line) => (
                <tr key={line.id}>
                  <td>{line.qtyOrdered} × {line.saleUnit.menuItem.name} ({line.saleUnit.name})</td>
                  <td className="actions">
                    {line.status === 'NOT_SENT' && <button className="secondary" onClick={() => void removeDraft(line)}>Xóa</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <label className="inline">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
        Đã đọc lại order cho khách
      </label>
      <button disabled={busy} onClick={() => void submitOrder()}>{busy ? 'Đang gửi…' : 'Gửi bếp/quầy'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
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

  const load = useCallback(() => {
    Promise.all([
      api<TicketLine[]>(`/stations/${station}/tickets`),
      api<MenuItem[]>(`/menu?includeInactive=true&station=${station}`),
    ])
      .then(([ticketLines, items]) => {
        setTickets(ticketLines)
        setMenu(items)
      })
      .catch((err) => setError((err as Error).message))
  }, [station])

  useEffect(() => { load() }, [load])
  useRealtimeEvent('order.sent', useCallback(() => load(), [load]))
  useRealtimeEvent('line.status_changed', useCallback(() => load(), [load]))
  useRealtimeEvent('ticket.table_changed', useCallback(() => load(), [load]))
  useRealtimeEvent('menu.availability_changed', useCallback(() => load(), [load]))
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
  useRealtimeEvent('reconnected', useCallback(() => load(), [load]))

  async function update(lineId: number, action: 'START' | 'READY', qty?: number) {
    setBusy(lineId)
    setError('')
    try {
      await api(`/order-lines/${lineId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ action, qty }),
      })
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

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
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section>
      <h2>{station === 'KITCHEN' ? 'Bếp' : 'Quầy bia'}</h2>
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
      {tickets.length === 0 && <p>Không có phiếu đang chờ.</p>}
      {tickets.map((line) => (
        <div className="ticket" key={line.lineId}>
          <div className="row">
            <strong>Bàn {line.tableCodes.join(', ')}</strong>
            <span>{line.waitingMinutes} phút{line.isLate ? ' - CHẬM' : ''}</span>
          </div>
          <div>{line.qtyOrdered - line.qtyPrepared}/{line.qtyOrdered} × {line.menuItemName} ({line.saleUnitName})</div>
          {line.note && <div>Ghi chú: {line.note}</div>}
          <div className="row">
            {line.status === 'SENT' && (
              <button disabled={busy === line.lineId} onClick={() => void update(line.lineId, 'START')}>Bắt đầu làm</button>
            )}
            {line.status !== 'READY' && (
              <button disabled={busy === line.lineId} onClick={() => void update(line.lineId, 'READY', line.remainingToPrepare)}>Làm xong</button>
            )}
          </div>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

export function ReadyLines() {
  const [lines, setLines] = useState<Array<{ id: number; sessionId: number; tables: { code: string }[]; menuItemName: string; saleUnitName: string; qtyReadyToServe: number }>>([])
  const [error, setError] = useState('')
  const load = useCallback(() => api<typeof lines>('/ready-lines').then(setLines).catch((err) => setError((err as Error).message)), [])
  useEffect(() => { load() }, [load])
  useRealtimeEvent('line.ready', useCallback(() => load(), [load]))
  useRealtimeEvent('reconnected', useCallback(() => load(), [load]))

  return (
    <section>
      <h2>Món sẵn sàng</h2>
      {lines.length === 0 && <p>Chưa có món chờ mang ra.</p>}
      {lines.map((line) => (
        <div className="ticket" key={line.id}>
          Bàn {line.tables.map((t) => t.code).join(', ')} - {line.qtyReadyToServe} × {line.menuItemName} ({line.saleUnitName})
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

export function MenuAdmin() {
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [taxGroups, setTaxGroups] = useState<{ id: number; name: string }[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ name: '', station: 'KITCHEN' as 'KITCHEN' | 'BAR', taxGroupId: '', unitName: 'Đĩa', price: '' })

  const load = useCallback(() => {
    Promise.all([api<MenuItem[]>('/menu?includeInactive=true'), api<{ id: number; name: string }[]>('/tax-groups')])
      .then(([items, groups]) => { setMenu(items); setTaxGroups(groups) })
      .catch((err) => setError((err as Error).message))
  }, [])

  useEffect(() => { load() }, [load])

  async function toggle(item: MenuItem) {
    setBusy(true)
    setError('')
    try {
      await api(`/menu-items/${item.id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ soldOut: !item.soldOut }),
      })
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/menu-items', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          station: form.station,
          taxGroupId: Number(form.taxGroupId),
          isAlcohol: form.station === 'BAR',
          quickServe: false,
          active: true,
          saleUnits: [{ name: form.unitName, price: Number(form.price), bottlesPerUnit: null, refundPerBottle: null }],
        }),
      })
      setForm({ name: '', station: 'KITCHEN', taxGroupId: '', unitName: 'Đĩa', price: '' })
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h2>Thực đơn và đơn vị bán</h2>
      <form onSubmit={create} className="row">
        <input required placeholder="Tên món" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value as 'KITCHEN' | 'BAR' })}>
          <option value="KITCHEN">Bếp</option>
          <option value="BAR">Quầy bia</option>
        </select>
        <select required value={form.taxGroupId} onChange={(e) => setForm({ ...form, taxGroupId: e.target.value })}>
          <option value="">Nhóm thuế</option>
          {taxGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <input required placeholder="Đơn vị" value={form.unitName} onChange={(e) => setForm({ ...form, unitName: e.target.value })} />
        <input required type="number" min="0" placeholder="Giá" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <button disabled={busy}>Thêm món</button>
      </form>
      <table>
        <tbody>
          {menu.map((item) => (
            <tr key={item.id}>
              <td>{item.name}<br /><small>{item.station === 'KITCHEN' ? 'Bếp' : 'Quầy bia'} · {item.saleUnits.map((u) => `${u.name} ${u.price.toLocaleString('vi-VN')}đ`).join(', ')}</small></td>
              <td className="actions">
                <button className="secondary" disabled={busy} onClick={() => void toggle(item)}>
                  {item.soldOut ? 'Mở bán' : 'Báo hết'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
