import { useCallback, useEffect, useState } from 'react'
import { publicApi } from './api'
import { realtimeClient, useRealtimeEvent, useRealtimeStatus } from './realtime'

interface TrackingSnapshot {
  tables: { code: string; area: string }[]
  lines: {
    id: number
    menuItemName: string
    saleUnitName: string
    qtyOrdered: number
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
  const hasSnapshot = snapshot !== null

  const load = useCallback(async () => {
    if (!token) {
      setError('Mã QR không hợp lệ hoặc phiên đã kết thúc')
      return
    }

    try {
      const current = await publicApi<TrackingSnapshot>(`/qr/${encodeURIComponent(token)}`)
      setSnapshot(current)
      setError('')
    } catch (err) {
      setSnapshot(null)
      setError((err as Error).message)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load, token])

  useEffect(() => {
    if (!hasSnapshot || !token) return
    realtimeClient.connectGuest(token)
    return () => realtimeClient.disconnect()
  }, [hasSnapshot, token])

  useRealtimeEvent('order.sent', useCallback(() => { void load() }, [load]))
  useRealtimeEvent('line.status_changed', useCallback(() => { void load() }, [load]))
  useRealtimeEvent('reconnected', useCallback(() => { void load() }, [load]))

  return (
    <section className="card wide qr-tracking">
      <h1>Theo dõi món tại bàn</h1>
      {snapshot && (
        <>
          <p>
            Bàn {snapshot.tables.map((table) => table.code).join(', ')}
            {snapshot.tables.length > 0 && ` · ${[...new Set(snapshot.tables.map((table) => table.area))].join(', ')}`}
          </p>
          <p className="muted">
            {realtimeStatus === 'connected' ? 'Đang cập nhật trực tiếp' : 'Đang kết nối cập nhật trực tiếp…'}
          </p>
          {snapshot.lines.length === 0 ? (
            <p>Chưa có món nào được gửi.</p>
          ) : (
            <ul className="qr-order-list">
              {snapshot.lines.map((line) => (
                <li key={line.id}>
                  <span>{line.qtyOrdered} × {line.menuItemName} ({line.saleUnitName})</span>
                  <strong>{statusNames[line.status] ?? line.status}</strong>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
