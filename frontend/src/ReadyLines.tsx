import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import { useRealtimeEvent } from './realtime'

export function ReadyLines() {
  const [lines, setLines] = useState<Array<{ id: number; sessionId: number; tables: { code: string }[]; menuItemName: string; saleUnitName: string; qtyReadyToServe: number }>>([])
  const [error, setError] = useState('')
  const load = useCallback(() => api<typeof lines>('/ready-lines').then(setLines).catch((err) => setError((err as Error).message)), [])
  useEffect(() => { load() }, [load])
  useRealtimeEvent('line.ready', load)
  useRealtimeEvent('reconnected', load)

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
