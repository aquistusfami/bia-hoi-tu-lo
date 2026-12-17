import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, publicApi } from './api'
import { realtimeClient, useRealtimeEvent, useRealtimeStatus } from './realtime'

interface TrackingSnapshot {
  tables: { code: string; area: string }[]
  lines: {
    id: number
    menuItemName: string
    saleUnitName: string
    qty: number
    status: string
  }[]
}

const statusNames: Record<string, string> = {
  SENT: 'Đã gửi',
  IN_PROGRESS: 'Đang làm',
  READY: 'Sẵn sàng',
  SERVED: 'Đã phục vụ',
  CANCELLED: 'Đã hủy',
  RETURNED: 'Đã trả',
}

export function QrTracking({ token }: { token: string }) {
  const [snapshot, setSnapshot] = useState<TrackingSnapshot | null>(null)
  const [error, setError] = useState('')
  const realtimeStatus = useRealtimeStatus()
  const version = useRef(0)
  const [ended, setEnded] = useState('')
  const close = useCallback((message: string) => {
    version.current++
    setSnapshot(null)
    setError('')
    setEnded(message)
  }, [])
  const hasSnapshot = snapshot !== null

  const load = useCallback(() => {
    if (!token || ended) return
    const request = ++version.current
    return publicApi<TrackingSnapshot>(`/qr/${encodeURIComponent(token)}`)
      .then((current) => {
        if (request !== version.current) return
        setSnapshot(current)
        setError('')
      })
      .catch((err: Error) => {
        if (request !== version.current) return
        if (err instanceof ApiError && err.status === 404) close('Mã QR không hợp lệ hoặc phiên đã kết thúc.')
        else setError(err.message)
      })
  }, [token, ended, close])

  useEffect(() => {
    if (ended || !token) return
    void load()
    // BR-B12: mã có thể hết hiệu lực khi mất kết nối, lúc đó WebSocket không nối lại được.
    const refresh = () => { void load() }
    const timer = window.setInterval(refresh, 15000)
    window.addEventListener('online', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', refresh)
    }
  }, [load, token, ended])

  useEffect(() => {
    if (!hasSnapshot || !token) return
    realtimeClient.connectGuest(token)
    return () => realtimeClient.disconnect()
  }, [hasSnapshot, token])

  useRealtimeEvent('session.closed', useCallback(() => close('Phiên phục vụ đã kết thúc. Cảm ơn quý khách!'), [close]))
  useRealtimeEvent('order.sent', useCallback(() => { void load() }, [load]))
  useRealtimeEvent('line.status_changed', useCallback(() => { void load() }, [load]))
  useRealtimeEvent('reconnected', useCallback(() => { void load() }, [load]))

  return (
    <section className="card wide qr-tracking">
      <h1>Theo dõi món tại bàn</h1>
      {ended && <p role="status">{ended}</p>}
      {token && snapshot && (
        <>
          <p>
            Bàn {snapshot.tables.map((table) => table.code).join(', ')}
            {snapshot.tables.length > 0 && ` · ${[...new Set(snapshot.tables.map((table) => table.area))].join(', ')}`}
          </p>
          <p className="muted">
            {realtimeStatus === 'connected' && !error ? 'Đang cập nhật trực tiếp' : 'Đang kết nối cập nhật trực tiếp…'}
          </p>
          {snapshot.lines.length === 0 ? (
            <p>Chưa có món nào được gửi.</p>
          ) : (
            <ul className="qr-order-list">
              {snapshot.lines.map((line) => (
                <li key={line.id}>
                  <span>{line.qty} × {line.menuItemName} ({line.saleUnitName})</span>
                  <strong>{statusNames[line.status] ?? line.status}</strong>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {(!token || error) && <p className="error" role="alert">{token ? error : 'Mã QR không hợp lệ hoặc phiên đã kết thúc'}</p>}
    </section>
  )
}
