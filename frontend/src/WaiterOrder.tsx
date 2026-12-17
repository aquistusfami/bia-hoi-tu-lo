import { fold } from './search'
import { useCallback, useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { api, ApiError } from './api'
import type { MenuItem } from './MenuAdmin'
import { createIdempotencyKey, useRealtimeEvent } from './realtime'

interface OpenSession {
  id: number
  status: string
  tables: { id: number; code: string; areaId: number }[]
  qrToken: string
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
  lines: DraftLine[]
}

// initialSessionId: mở từ sơ đồ bàn khi chạm bàn đang có khách.
export function WaiterOrder({ userId, initialSessionId }: { userId: number; initialSessionId?: number }) {
  const [sessions, setSessions] = useState<OpenSession[]>([])
  const [sessionId, setSessionId] = useState(initialSessionId ? String(initialSessionId) : '')
  const [group, setGroup] = useState<'ALL' | 'BAR' | 'KITCHEN'>('ALL')
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [query, setQuery] = useState('')
  const [orders, setOrders] = useState<SessionOrder[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [compact, setCompact] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [sent, setSent] = useState('')
  const pendingSubmitRef = useRef<{ orderId: number; key: string } | null>(null)

  const load = useCallback(() => {
    return Promise.all([
      api<OpenSession[]>('/sessions/open'),
      api<MenuItem[]>('/menu'),
    ]).then(async ([open, items]) => {
      // BR-B07: chạm bàn của phục vụ khác trên sơ đồ thì vẫn gọi món được, bằng order nháp riêng của mình.
      if (initialSessionId && !open.some((s) => s.id === initialSessionId)) {
        const other = await api<{ session: { id: number; status: string; qrToken: string; tables: { table: OpenSession['tables'][number] }[] } }>(
          `/sessions/${initialSessionId}/orders`,
        ).then((r) => ({ ...r.session, tables: r.session.tables.map((t) => t.table) })).catch(() => null)
        if (other) open.push(other)
      }
      setError('')
      setSessions(open)
      // Phiên đã đóng không còn trong /sessions/open thì bỏ chọn. Phiên Đã thanh toán vẫn gọi thêm được (BR-B01).
      // Chỉ có một bàn đang phục vụ thì chọn sẵn, đỡ một lần chạm.
      setSessionId((cur) => (open.some((s) => String(s.id) === cur) ? cur : open.length === 1 ? String(open[0].id) : ''))
      setMenu(items)
    }).catch(async (err: Error) => {
      setError(err.message)
      const items = await api<MenuItem[]>('/menu').catch(() => [])
      setMenu(items)
    })
  }, [initialSessionId])

  useEffect(() => { void load() }, [load])

  // Đổi bàn: bỏ giỏ, xác nhận đọc lại (BR-B04) và khóa chống trùng bàn cũ (BR-B06), bỏ qua phản hồi về muộn.
  const [cartSessionId, setCartSessionId] = useState(sessionId)
  if (cartSessionId !== sessionId) {
    setCartSessionId(sessionId)
    setCompact(false)
    setOrders([])
    setConfirmed(false)
    setSent('')
  }
  useEffect(() => {
    pendingSubmitRef.current = null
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

  // BR-B07: mỗi nhân viên một order nháp; giỏ và Bớt 1 chỉ đụng dòng của chính mình.
  const draftOrder = orders.find((o) => !o.sentAt && o.createdById === userId)
  const draftLines = draftOrder?.lines ?? []

  async function addLine(saleUnitId: number) {
    if (!sessionId) return setError('Chọn phiên/bàn trước')
    setBusy(true)
    setError('')
    setSent('')
    try {
      // Chạm lại món đã có trong giỏ thì tăng số lượng dòng nháp, để bếp nhận một dòng "2 × Lạc rang".
      const same = draftLines.find((l) => l.saleUnit.id === saleUnitId && l.status === 'NOT_SENT' && !l.note)
      if (same) await api(`/order-lines/${same.id}`, { method: 'PATCH', body: JSON.stringify({ qtyOrdered: same.qtyOrdered + 1 }) })
      else await api(`/sessions/${sessionId}/draft-lines`, {
        method: 'POST',
        body: JSON.stringify({ saleUnitId, qtyOrdered: 1 }),
      })
      pendingSubmitRef.current = null
      setConfirmed(false)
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
    if (!draftOrder) return setError('Chưa có món trong giỏ để gửi')
    setBusy(true)
    setError('')

    // BR-B06: đổi bàn hoặc sửa giỏ đã xóa khóa. Lỗi mạng và 5xx giữ khóa của đúng nháp.
    const pending = pendingSubmitRef.current
    const requestKey = pending?.orderId === draftOrder.id ? pending.key : createIdempotencyKey()
    pendingSubmitRef.current = { orderId: draftOrder.id, key: requestKey }

    try {
      await api(`/sessions/${sessionId}/orders/submit`, {
        method: 'POST',
        headers: { 'idempotency-key': requestKey },
        body: JSON.stringify({ orderId: draftOrder.id, confirmedReadBack: true }),
      })
    } catch (err) {
      if (err instanceof ApiError && err.status < 500) {
        pendingSubmitRef.current = null
        setError(err.message)
      } else {
        setError('Chưa rõ bếp/quầy đã nhận order. Bấm gửi lại để kiểm tra mà không tạo order trùng.')
      }
      setBusy(false)
      return
    }

    pendingSubmitRef.current = null
    setConfirmed(false)
    setCompact(false)
    setSent(`Đã gửi ${draftLines.reduce((n, l) => n + l.qtyOrdered, 0)} phần tới bếp/quầy`)
    setOrders((prev) => prev.filter((o) => o.id !== draftOrder.id))

    // Tách lỗi tải lại khỏi lỗi gửi để không hiểu nhầm là gửi thất bại và không giữ lại khóa cũ.
    try {
      const r = await api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      setOrders(r.orders)
    } catch (err) {
      setError(`Đã gửi bếp/quầy nhưng không tải lại được order: ${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  async function removeDraft(line: DraftLine) {
    setBusy(true)
    try {
      if (line.qtyOrdered > 1) await api(`/order-lines/${line.id}`, { method: 'PATCH', body: JSON.stringify({ qtyOrdered: line.qtyOrdered - 1 }) })
      else await api(`/order-lines/${line.id}`, { method: 'DELETE' })
      pendingSubmitRef.current = null
      setConfirmed(false)
      const r = await api<{ session: unknown; orders: SessionOrder[] }>(`/sessions/${sessionId}/orders`)
      setOrders(r.orders)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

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
  const q = fold(query.trim())
  // Đang tìm thì tìm trong mọi nhóm, khỏi phải đổi nhóm trước.
  const shown = menu.filter((m) => m.active && !m.soldOut && (q ? fold(m.name).includes(q) : group === 'ALL' || m.station === group))

  return (
    <section className="order">
      <div className="menu-browser">
        <h2>Gọi món</h2>
        {sessions.length === 0 && <p className="muted">Chưa có bàn nào đang phục vụ. Mở phiên ở Sơ đồ bàn trước.</p>}
        <div className="chips" role="group" aria-label="Bàn">
          {sessions.map((s) => (
            <button key={s.id} type="button" className="chip" aria-pressed={String(s.id) === sessionId} disabled={busy} onClick={() => { setSessionId(String(s.id)); setSent('') }}>
              {s.tables.map((t) => t.code).join(', ')}
            </button>
          ))}
        </div>
        {selectedSession && (
          <details className="qr-share">
            <summary>Mã QR cho khách theo dõi món</summary>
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
        <input
          type="search"
          className="menu-search"
          placeholder="Tìm món, gõ không dấu cũng được"
          aria-label="Tìm món"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {q && shown.length === 0 && <p className="muted">Không có món nào khớp “{query.trim()}”, hoặc món đó đang hết.</p>}
        {sessions.length > 0 && !sessionId && <p className="hint">Chọn bàn ở trên để gọi món.</p>}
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
        {error && !selectedSession && <p className="error" role="alert">{error}</p>}
      </div>
      {selectedSession && (
        <div className="cart">
          <div className="cart-head">
            <strong>Bàn {selectedSession.tables.map((t) => t.code).join(', ')}</strong>
            <span>{cart.length === 0 ? 'Chưa chọn món' : `${cart.reduce((n, c) => n + c.qty, 0)} phần chưa gửi`}</span>
            {cart.length > 0 && (
              <button type="button" className="secondary" aria-expanded={!compact} onClick={() => setCompact(!compact)}>
                {compact ? 'Xem giỏ' : 'Thu gọn'}
              </button>
            )}
          </div>
          {!compact && cart.length > 0 && (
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
          {error && <p className="error" role="alert">{error}</p>}
          {sent && !error && <p className="notice" role="status">{sent}</p>}
          {!compact && <div className="row" hidden={!cart.length}>
            <label className="inline">
              <input type="checkbox" disabled={!cart.length} checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              Đã đọc lại order cho khách
            </label>
            <button disabled={busy || cart.length === 0} onClick={() => void submitOrder()}>{busy ? 'Đang gửi…' : 'Gửi bếp/quầy'}</button>
          </div>}
        </div>
      )}
    </section>
  )
}
