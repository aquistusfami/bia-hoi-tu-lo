import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

// UC-G03 khu vực và bàn (#105), chỉ quản ca. Không có nút xóa: bỏ bàn thì cho Ngừng sử dụng.
type Status = 'AVAILABLE' | 'OCCUPIED' | 'NEEDS_CLEANING' | 'OUT_OF_SERVICE'
interface Table { id: number; code: string; capacity: number; status: Status }
interface Area { id: number; name: string; tables: Table[] }

const statusText: Record<Status, string> = {
  AVAILABLE: 'Trống',
  OCCUPIED: 'Có khách',
  NEEDS_CLEANING: 'Chờ dọn',
  OUT_OF_SERVICE: 'Ngừng sử dụng',
}
const emptyTable = { id: 0, code: '', capacity: '4', areaId: '' }

export function TableAdmin() {
  const [areas, setAreas] = useState<Area[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [area, setArea] = useState({ id: 0, name: '' }) // id = 0 là thêm mới
  const [table, setTable] = useState(emptyTable)
  // Bấm Sửa / Đổi tên ở cuối danh sách: đưa con trỏ (và màn hình) về form ở đầu.
  const areaInput = useRef<HTMLInputElement>(null)
  const codeInput = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    api<Area[]>('/floor-plan').then(setAreas).catch((e: Error) => setError(e.message))
  }, [])
  useEffect(() => { load() }, [load])

  async function send(method: 'POST' | 'PATCH', path: string, body: unknown) {
    setBusy(true)
    setError('')
    try {
      await api(path, { method, body: JSON.stringify(body) })
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
      load()
    }
  }

  async function saveArea(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const ok = await send(area.id ? 'PATCH' : 'POST', area.id ? `/areas/${area.id}` : '/areas', { name: area.name })
    if (ok) setArea({ id: 0, name: '' })
  }

  async function saveTable(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const body = { code: table.code, capacity: Number(table.capacity), areaId: Number(table.areaId) }
    const ok = await send(table.id ? 'PATCH' : 'POST', table.id ? `/tables/${table.id}` : '/tables', body)
    if (ok) setTable(emptyTable)
  }

  return (
    <section>
      <h2>Khu vực và bàn</h2>
      {error && <p className="error" role="alert">{error}</p>}

      <form onSubmit={saveArea} className="row">
        <input ref={areaInput} required maxLength={50} aria-label="Tên khu vực" placeholder="Tên khu vực" value={area.name} onChange={(e) => setArea({ ...area, name: e.target.value })} />
        <button disabled={busy}>{area.id ? 'Lưu tên khu' : 'Thêm khu vực'}</button>
        {area.id > 0 && <button type="button" className="secondary" onClick={() => setArea({ id: 0, name: '' })}>Hủy</button>}
      </form>

      <form onSubmit={saveTable} className="row">
        <input ref={codeInput} required maxLength={10} aria-label="Số bàn" placeholder="Số bàn" value={table.code} onChange={(e) => setTable({ ...table, code: e.target.value })} />
        <input required type="number" min={1} max={100} aria-label="Sức chứa" placeholder="Sức chứa" value={table.capacity} onChange={(e) => setTable({ ...table, capacity: e.target.value })} />
        <select required aria-label="Khu vực" value={table.areaId} onChange={(e) => setTable({ ...table, areaId: e.target.value })}>
          <option value="">Khu vực</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <button disabled={busy}>{table.id ? 'Lưu bàn' : 'Thêm bàn'}</button>
        {table.id > 0 && <button type="button" className="secondary" onClick={() => setTable(emptyTable)}>Hủy</button>}
      </form>

      {areas.map((a) => (
        <div key={a.id}>
          <h3>
            {a.name}{' '}
            <button type="button" className="secondary" onClick={() => { setArea({ id: a.id, name: a.name }); areaInput.current?.focus() }}>Đổi tên</button>
          </h3>
          {a.tables.length === 0 && <p className="muted">Chưa có bàn.</p>}
          <table>
            <tbody>
              {a.tables.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.code}</b><br /><small>{t.capacity} chỗ · {statusText[t.status]}</small></td>
                  <td className="actions">
                    <button type="button" className="secondary" disabled={busy} onClick={() => { setTable({ id: t.id, code: t.code, capacity: String(t.capacity), areaId: String(a.id) }); codeInput.current?.focus() }}>Sửa</button>
                    {(t.status === 'AVAILABLE' || t.status === 'OUT_OF_SERVICE') && (
                      <button type="button" className="secondary" disabled={busy} onClick={() => void send('PATCH', `/tables/${t.id}`, { status: t.status === 'AVAILABLE' ? 'OUT_OF_SERVICE' : 'AVAILABLE' })}>
                        {t.status === 'AVAILABLE' ? 'Ngừng sử dụng' : 'Dùng lại'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  )
}
