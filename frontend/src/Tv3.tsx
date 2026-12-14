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
  createdById: number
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

// initialSessionId: mở từ sơ đồ bàn khi chạm bàn đang có khách.
export function WaiterOrder({ userId, initialSessionId }: { userId: number; initialSessionId?: number }) {
  const [sessions, setSessions] = useState<OpenSession[]>([])
  const [sessionId, setSessionId] = useState(initialSessionId ? String(initialSessionId) : '')
  const [group, setGroup] = useState<'ALL' | 'BAR' | 'KITCHEN'>('ALL')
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
      // BR-B07: chạm bàn của phục vụ khác trên sơ đồ thì vẫn gọi món được, bằng order nháp riêng của mình.
      if (initialSessionId && !open.some((s) => s.id === initialSessionId)) {
        const other = await api<{ session: { id: number; status: string; qrToken: string; tables: { table: OpenSession['tables'][number] }[] } }>(
          `/sessions/${initialSessionId}/orders`,
        ).then((r) => ({ ...r.session, tables: r.session.tables.map((t) => t.table) })).catch(() => null)
        if (other) open.push(other)
      }
      setSessions(open)
      // Phiên đã đóng không còn trong /sessions/open thì bỏ chọn. Phiên Đã thanh toán vẫn gọi thêm được (BR-B01).
      setSessionId((cur) => (open.some((s) => String(s.id) === cur) ? cur : ''))
      setMenu(items)
    } catch (err) {
      setError((err as Error).message)
      const items = await api<MenuItem[]>('/menu').catch(() => [])
      setMenu(items)
      return
    }
  }, [initialSessionId])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    api<MenuItem[]>('/menu').then(setMenu).catch((err) => setError((err as Error).message))
  }, [])

  // Đổi bàn: bỏ giỏ và xác nhận đọc lại của bàn cũ (BR-B04), bỏ qua phản hồi về muộn của bàn cũ.
  useEffect(() => {
    setOrders([])
    setConfirmed(false)
    if (!sessionId) return
    let stale = false
    api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      .then((r) => { if (!stale) setOrders(r.orders) })
      .catch((err) => { if (!stale) setError((err as Error).message) })
    return () => { stale = true }
  }, [sessionId])

  useRealtimeEvent('reconnected', useCallback(() => { void load() }, [load]))
  useRealtimeEvent('menu.availability_changed', useCallback(() => { void load() }, [load]))
  const selectedSession = sessions.find((session) => String(session.id) === sessionId)

  async function addLine(saleUnitId: number) {
    if (!sessionId) return setError('Chọn phiên/bàn trước')
    setBusy(true)
    setError('')
    try {
      // Chạm lại món đã có trong giỏ thì tăng số lượng dòng nháp, để bếp nhận một dòng "2 × Lạc rang".
      const same = draftLines.find((l) => l.saleUnit.id === saleUnitId && l.status === 'NOT_SENT' && !l.note)
      if (same) await api(`/order-lines/${same.id}`, { method: 'PATCH', body: JSON.stringify({ qtyOrdered: same.qtyOrdered + 1 }) })
      else await api(`/sessions/${sessionId}/draft-lines`, {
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
      if (line.qtyOrdered > 1) await api(`/order-lines/${line.id}`, { method: 'PATCH', body: JSON.stringify({ qtyOrdered: line.qtyOrdered - 1 }) })
      else await api(`/order-lines/${line.id}`, { method: 'DELETE' })
      const r = await api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      setOrders(r.orders)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  // BR-B07: mỗi nhân viên một order nháp; giỏ và Bớt 1 chỉ đụng dòng của chính mình.
  const draftLines = orders.flatMap((o) => (o.sentAt || o.createdById !== userId ? [] : o.lines))
  // Mỗi lần chạm thêm một dòng số lượng 1; giỏ gộp theo đơn vị bán cho dễ đọc lại với khách.
  const byUnit = new Map<number, DraftLine[]>()
  for (const l of draftLines) byUnit.set(l.saleUnit.id, [...(byUnit.get(l.saleUnit.id) ?? []), l])
  const cart = [...byUnit.values()].map((lines) => ({
    unit: lines[0].saleUnit,
    qty: lines.reduce((n, l) => n + l.qtyOrdered, 0),
    removable: lines.filter((l) => l.status === 'NOT_SENT'),
  }))
  const qtyInCart = (unitId: number) => cart.find((c) => c.unit.id === unitId)?.qty ?? 0
  const groups = { ALL: 'Tất cả', BAR: 'Bia, đồ uống', KITCHEN: 'Món bếp' } as const
  const shown = menu.filter((m) => m.active && !m.soldOut && (group === 'ALL' || m.station === group))

  return (
    <section className="order">
      <h2>Gọi món</h2>
      {sessions.length === 0 && <p className="muted">Chưa có bàn nào đang phục vụ. Mở phiên ở Sơ đồ bàn trước.</p>}
      <div className="chips" role="group" aria-label="Bàn">
        {sessions.map((s) => (
          <button key={s.id} type="button" className="chip" aria-pressed={String(s.id) === sessionId} disabled={busy} onClick={() => setSessionId(String(s.id))}>
            {s.tables.map((t) => t.code).join(', ')}
          </button>
        ))}
      </div>
      {selectedSession && (
        <details className="qr-share">
          <summary>Mã QR cho khách theo dõi món (BR-B12)</summary>
          <QRCodeSVG value={`${window.location.origin}/qr/${encodeURIComponent(selectedSession.qrToken)}`} size={180} />
          <a href={`/qr/${encodeURIComponent(selectedSession.qrToken)}`} target="_blank" rel="noreferrer">
            Mở trang theo dõi
          </a>
        </details>
      )}
      <div className="chips" role="group" aria-label="Nhóm món">
        {(Object.keys(groups) as (keyof typeof groups)[]).map((g) => (
          <button key={g} type="button" className="chip" aria-pressed={group === g} onClick={() => setGroup(g)}>{groups[g]}</button>
        ))}
      </div>
      <div className="menu-grid">
        {shown.flatMap((item) => item.saleUnits.map((unit) => (
          <button key={unit.id} type="button" className="menu-tile" disabled={busy || !sessionId} onClick={() => void addLine(unit.id)}>
            <span className="name">{item.name}</span>
            <span className="unit">{unit.name}</span>
            <span className="price">{unit.price.toLocaleString('vi-VN')}đ</span>
            {qtyInCart(unit.id) > 0 && <span className="in-cart" aria-label={`Đã chọn ${qtyInCart(unit.id)}`}>{qtyInCart(unit.id)}</span>}
          </button>
        )))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {selectedSession && (
        <div className="cart">
          <div className="cart-head">
            <strong>Bàn {selectedSession.tables.map((t) => t.code).join(', ')}</strong>
            <span>{cart.length === 0 ? 'Chưa chọn món' : `${cart.reduce((n, c) => n + c.qty, 0)} phần chưa gửi`}</span>
          </div>
          {cart.length > 0 && (
            <ul className="cart-lines">
              {cart.map((c) => (
                <li key={c.unit.id}>
                  <span><b>{c.qty}</b> × {c.unit.menuItem.name} ({c.unit.name})</span>
                  {c.removable.length > 0 && (
                    <button type="button" className="secondary" disabled={busy} onClick={() => void removeDraft(c.removable[c.removable.length - 1])}>Bớt 1</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <label className="inline">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              Đã đọc lại order cho khách
            </label>
            <button disabled={busy || cart.length === 0} onClick={() => void submitOrder()}>{busy ? 'Đang gửi…' : 'Gửi bếp/quầy'}</button>
          </div>
        </div>
      )}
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
      {lines.length === 0 && <p className="muted">Chưa có món chờ mang ra.</p>}
      {lines.map((line) => (
        <div className="ready-line" key={line.id}>
          Bàn {line.tables.map((t) => t.code).join(', ')} - {line.qtyReadyToServe} × {line.menuItemName} ({line.saleUnitName})
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

export function MenuAdmin() {
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [taxGroups, setTaxGroups] = useState<{ id: number; name: string; forAlcohol: boolean }[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const emptyForm = { name: '', station: 'KITCHEN' as 'KITCHEN' | 'BAR', isAlcohol: false, taxGroupId: '', unitName: 'Đĩa', price: '' }
  const [form, setForm] = useState(emptyForm)

  const load = useCallback(() => {
    Promise.all([api<MenuItem[]>('/menu?includeInactive=true'), api<{ id: number; name: string; forAlcohol: boolean }[]>('/tax-groups')])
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
          isAlcohol: form.isAlcohol,
          quickServe: false,
          active: true,
          saleUnits: [{ name: form.unitName, price: Number(form.price), bottlesPerUnit: null, refundPerBottle: null }],
        }),
      })
      setForm(emptyForm)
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
        <label>
          <input type="checkbox" checked={form.isAlcohol} onChange={(e) => setForm({ ...form, isAlcohol: e.target.checked, taxGroupId: '' })} />
          Bia, rượu
        </label>
        <select required value={form.taxGroupId} onChange={(e) => setForm({ ...form, taxGroupId: e.target.value })}>
          <option value="">Nhóm thuế</option>
          {/* BR-H01: món bia, rượu chỉ chọn được nhóm thuế bia rượu */}
          {taxGroups.filter((g) => !form.isAlcohol || g.forAlcohol).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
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
