import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'

// Trả đồ chai/lon/két (UC-E01 bước 4–7, A2–A5; BR-C08, BR-E02, BR-E04).
// API: backend/src/session/return-request.controller.ts. Thiết kế: docs/dac-ta/nhom-c-phan-tich-thiet-ke.md mục 6.

interface ReturnableLine {
  lineId: number
  menuItemName: string
  saleUnitName: string
  byBottle: boolean // dòng két: nhập số chai (BR-E04)
  bottlesPerUnit: number | null
  qtyServed: number
  qtyWaived: number
  qtyReturned: number
  bottlesReturned: number
  maxReturn: number
  version: number
  pending: { id: number; quantity: number; requestedBy: string; createdAt: string } | null
}

interface PendingReturn {
  id: number
  sessionId: number
  tables: string[]
  lineId: number
  menuItemName: string
  saleUnitName: string
  byBottle: boolean
  quantity: number
  requestedBy: string
  createdAt: string
}

// Mã lỗi nghiệp vụ trong thân lỗi (ApiError.code); đọc mềm để không phụ thuộc lớp lỗi cụ thể.
const codeOf = (err: unknown) => (err as { code?: string }).code
const unitLabel = (byBottle: boolean, saleUnitName: string) => (byBottle ? 'chai' : saleUnitName)

/**
 * Kiểm đồ cho phục vụ, thu ngân (UC-E01 bước 4–5, A2, A3, A5). Gắn vào trang thanh toán:
 * `<ReturnEntryPanel sessionId={id} onChecked={() => setChecked(true)} />`, chỉ cho lập tạm tính khi đã kiểm đồ (BR-E02).
 * onChecked gọi khi: phiên không có đồ chai/lon/két (A2), bấm "Không có đồ trả", hoặc mọi yêu cầu đã gửi được quầy bia xử lý.
 */
export function ReturnEntryPanel({ sessionId, onChecked }: { sessionId: number; onChecked: () => void }) {
  const [lines, setLines] = useState<ReturnableLine[] | null>(null)
  const [qty, setQty] = useState<Record<number, string>>({})
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // Trang cha thường truyền arrow mới mỗi lần render: giữ trong ref để không tải lại liên tục.
  const onCheckedRef = useRef(onChecked)
  useEffect(() => { onCheckedRef.current = onChecked }, [onChecked])

  const load = useCallback(
    () =>
      api<ReturnableLine[]>(`/sessions/${sessionId}/returnable-lines`)
        .then((r) => {
          setLines(r)
          const waiting = r.some((l) => l.pending)
          if (r.length === 0) onCheckedRef.current() // A2: không có đồ chai/lon/két
          else if (sent && !waiting) {
            setNotice('Quầy bia đã xác nhận đồ trả.')
            onCheckedRef.current()
          }
        })
        .catch((e: Error) => setError(e.message)),
    [sessionId, sent],
  )

  useEffect(() => { load() }, [load])
  useRealtimeRooms([`session:${sessionId}`])
  const reload = useCallback(() => { load() }, [load])
  useRealtimeEvent('return.changed', reload)
  useRealtimeEvent('return.resolved', reload) // A4: quầy nhận ít hơn số ghi thì danh sách hiện số mới
  useRealtimeEvent('reconnected', reload)

  const waiting = lines?.some((l) => l.pending) ?? false

  async function submit() {
    if (!lines) return
    setError('')
    setNotice('')
    const items = []
    for (const l of lines) {
      const raw = qty[l.lineId]?.trim()
      if (!raw || raw === '0') continue
      const n = Number(raw)
      if (!Number.isInteger(n) || n < 0 || n > l.maxReturn) {
        setError(`${l.menuItemName}: số trả phải từ 0 đến ${l.maxReturn} ${unitLabel(l.byBottle, l.saleUnitName)}`) // A3
        return
      }
      items.push({ orderLineId: l.lineId, quantity: n, version: l.version })
    }
    if (!items.length) {
      setError('Chưa nhập số đồ trả. Không có đồ trả thì bấm "Không có đồ trả".')
      return
    }
    setBusy(true)
    try {
      await api(`/sessions/${sessionId}/return-requests`, { method: 'POST', body: JSON.stringify({ lines: items }) })
      setQty({})
      setSent(true)
      setNotice('Đã gửi quầy bia, chờ xác nhận đồ trả.')
    } catch (err) {
      setError((err as Error).message)
      if (codeOf(err) === 'LINE_CHANGED' || codeOf(err) === 'RETURN_PENDING') await load()
    } finally {
      setBusy(false)
    }
  }

  async function withdraw(id: number) {
    setError('')
    setBusy(true)
    try {
      await api(`/return-requests/${id}/withdraw`, { method: 'POST' })
      setNotice('Đã rút yêu cầu trả, khách giữ lại đồ.')
      setSent(true) // rút hết thì coi như đã kiểm đồ (A5)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
      await load()
    }
  }

  return (
    <section aria-label="Kiểm đồ">
      <h2>Kiểm đồ trả lại</h2>
      {lines === null && !error && <p>Đang tải…</p>}
      {lines?.length === 0 && <p>Không có đồ chai, lon, két.</p>}
      {lines && lines.length > 0 && (
        <>
          <p className="muted">Chỉ nhận chai, lon còn nguyên nắp (P07). Dòng két nhập theo số chai.</p>
          {lines.map((l) => (
            <div key={l.lineId} className="return-line">
              <div>
                <strong>{l.menuItemName}</strong> ({l.saleUnitName})
                <div className="muted">
                  Đã phục vụ {l.qtyServed}
                  {l.byBottle && ` × ${l.bottlesPerUnit} chai`}
                  {l.qtyWaived > 0 && ` · miễn ${l.qtyWaived}`}
                  {l.qtyReturned > 0 && ` · đã trả ${l.qtyReturned}`}
                  {l.bottlesReturned > 0 && ` · đã trả ${l.bottlesReturned} chai`}
                </div>
                {l.pending && (
                  <div>Chờ quầy bia xác nhận {l.pending.quantity} {unitLabel(l.byBottle, l.saleUnitName)} ({l.pending.requestedBy})</div>
                )}
              </div>
              {l.pending ? (
                <button type="button" className="secondary" disabled={busy} onClick={() => withdraw(l.pending!.id)}>Rút yêu cầu</button>
              ) : (
                <label className="inline">
                  Trả
                  <input
                    aria-label={`Số trả ${l.menuItemName}`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={l.maxReturn}
                    step={1}
                    placeholder="0"
                    value={qty[l.lineId] ?? ''}
                    onChange={(e) => setQty({ ...qty, [l.lineId]: e.target.value })}
                  />
                  / {l.maxReturn} {unitLabel(l.byBottle, l.saleUnitName)}
                </label>
              )}
            </div>
          ))}
          <div className="row">
            <button type="button" disabled={busy || lines.every((l) => l.pending)} onClick={submit}>Gửi quầy xác nhận</button>
            <button type="button" className="secondary" disabled={busy || waiting} onClick={() => onCheckedRef.current()}>Không có đồ trả</button>
          </div>
          {waiting && <p role="status">Chờ quầy bia xác nhận đồ trả, chưa lập tạm tính được (A5).</p>}
        </>
      )}
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

/**
 * Xác nhận đồ trả trên màn quầy bia (UC-E01 bước 6–7, A4). Quầy bia, quản ca đã ở phòng station:BAR.
 * Nhận ít hơn số ghi thì sửa số trước khi xác nhận; nhận 0 là không nhận được món nào.
 */
export function ReturnConfirmPanel() {
  const [rows, setRows] = useState<PendingReturn[] | null>(null)
  const [qty, setQty] = useState<Record<number, string>>({})
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(
    () => api<PendingReturn[]>('/return-requests/pending').then(setRows).catch((e: Error) => setError(e.message)),
    [],
  )
  useEffect(() => { load() }, [load])
  const reload = useCallback(() => { load() }, [load])
  useRealtimeEvent('return.requested', reload)
  useRealtimeEvent('return.resolved', reload)
  useRealtimeEvent('reconnected', reload)

  async function confirm(r: PendingReturn) {
    setError('')
    const raw = qty[r.id] ?? String(r.quantity)
    const n = Number(raw)
    if (!Number.isInteger(n) || n < 0 || n > r.quantity) {
      setError(`Số nhận phải từ 0 đến ${r.quantity}`) // A4
      return
    }
    setBusyId(r.id)
    try {
      await api(`/return-requests/${r.id}/confirm`, { method: 'POST', body: JSON.stringify({ confirmedQty: n }) })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId(null)
      await load()
    }
  }

  return (
    <section aria-label="Xác nhận đồ trả">
      <h2>Đồ trả chờ xác nhận</h2>
      {rows === null && !error && <p>Đang tải…</p>}
      {rows?.length === 0 && <p>Không có đồ trả chờ xác nhận.</p>}
      {rows?.map((r) => (
        <div key={r.id} className="return-line">
          <div>
            <strong>Bàn {r.tables.join(', ') || '?'}</strong>: {r.menuItemName} ({r.saleUnitName})
            <div className="muted">Ghi {r.quantity} {unitLabel(r.byBottle, r.saleUnitName)} · {r.requestedBy} · {new Date(r.createdAt).toLocaleTimeString('vi-VN')}</div>
          </div>
          <label className="inline">
            Nhận
            <input
              aria-label={`Số nhận ${r.menuItemName}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={r.quantity}
              step={1}
              value={qty[r.id] ?? String(r.quantity)}
              onChange={(e) => setQty({ ...qty, [r.id]: e.target.value })}
            />
          </label>
          <button type="button" disabled={busyId !== null} onClick={() => confirm(r)}>
            {busyId === r.id ? 'Đang ghi…' : 'Xác nhận'}
          </button>
        </div>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
