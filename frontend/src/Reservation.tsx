import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api } from './api'

interface Table {
  id: number
  code: string
  capacity: number
  status: string
}

interface Area {
  id: number
  name: string
  tables: Table[]
}

interface ReservationItem {
  id: number
  customerName: string
  phone: string
  guestCount: number
  arrivalTime: string
  note?: string
  status: string
  tables: {
    tableId: number
    table?: Table
  }[]
}

const statusText: Record<string, string> = {
  BOOKED: 'Đã đặt',
  CHECKED_IN: 'Đã nhận khách',
  CANCELLED: 'Đã hủy',
  NO_SHOW: 'Không đến',
}

export function Reservation({
  onOpenSession,
}: {
  onOpenSession?: (id: number) => void
}) {
  const [areas, setAreas] = useState<Area[]>([])
  const [items, setItems] = useState<ReservationItem[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [customerName, setCustomerName] = useState('')
  const [phone, setPhone] = useState('')
  const [guestCount, setGuestCount] = useState(4)
  const [arrivalTime, setArrivalTime] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [plan, reservations] = await Promise.all([
        api<Area[]>('/floor-plan'),
        api<ReservationItem[]>('/reservations'),
      ])

      setAreas(plan)
      setItems(reservations)
    } catch (err) {
      setError((err as Error).message)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const tables = areas.flatMap((area) => area.tables)

  const capacity = tables
    .filter((table) => picked.includes(table.id))
    .reduce((sum, table) => sum + table.capacity, 0)

  function toggle(id: number) {
    setPicked((old) =>
      old.includes(id)
        ? old.filter((value) => value !== id)
        : [...old, id],
    )
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    setMessage('')

    if (capacity < guestCount) {
      setError('Tổng sức chứa của các bàn không đủ')
      return
    }

    setBusy(true)

    try {
      await api('/reservations', {
        method: 'POST',
        body: JSON.stringify({
          customerName,
          phone,
          guestCount,
          arrivalTime: new Date(arrivalTime).toISOString(),
          note: note || undefined,
          tableIds: picked,
        }),
      })

      setMessage('Đặt bàn thành công')
      setCustomerName('')
      setPhone('')
      setGuestCount(4)
      setArrivalTime('')
      setNote('')
      setPicked([])

      await load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function checkIn(id: number) {
    if (!window.confirm('Xác nhận khách đã đến?')) return

    setBusy(true)
    setError('')
    setMessage('')

    try {
      const session = await api<{ id: number }>(
        `/sessions/from-reservation/${id}`,
        { method: 'POST' },
      )

      setMessage(`Đã mở phiên phục vụ ${session.id}`)
      await load()
      onOpenSession?.(session.id)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h2>Đặt bàn</h2>

      {error && (
        <p className="error" role="alert">{error}</p>
      )}

      {message && (
        <p role="status">{message}</p>
      )}

      <form className="card" onSubmit={submit}>
        <h3>Tạo lượt đặt bàn</h3>

        <label>
          Tên khách hàng
          <input
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            required
          />
        </label>

        <label>
          Số điện thoại
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
        </label>

        <label>
          Số lượng khách
          <input
            type="number"
            min={1}
            value={guestCount}
            onChange={(e) => setGuestCount(Number(e.target.value))}
            required
          />
        </label>

        <label>
          Thời gian đến
          <input
            type="datetime-local"
            value={arrivalTime}
            onChange={(e) => setArrivalTime(e.target.value)}
            required
          />
        </label>

        <label>
          Ghi chú
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        <h3>Chọn bàn</h3>

        {areas.map((area) => (
          <div className="area" key={area.id}>
            <h4>{area.name}</h4>

            <div className="table-grid">
              {area.tables.map((table) => (
                <button
                  key={table.id}
                  type="button"
                  className={`table-tile ${table.status}`}
                  aria-pressed={picked.includes(table.id)}
                  disabled={
                    busy || table.status === 'OUT_OF_SERVICE'
                  }
                  onClick={() => toggle(table.id)}
                >
                  <span className="code">{table.code}</span>
                  <span className="meta">
                    {table.capacity} chỗ
                  </span>
                  {picked.includes(table.id) && (
                    <span>✓ Đã chọn</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ))}

        <p>
          Đã chọn {picked.length} bàn · Sức chứa {capacity} khách
        </p>

        <button
          disabled={
            busy ||
            picked.length === 0 ||
            capacity < guestCount
          }
        >
          {busy ? 'Đang xử lý…' : 'Xác nhận đặt bàn'}
        </button>
      </form>

      <h3>Danh sách lượt đặt</h3>

      <button
        className="secondary"
        disabled={busy}
        onClick={() => void load()}
      >
        Làm mới danh sách
      </button>

      {items.length === 0 && (
        <p className="muted">Chưa có lượt đặt bàn.</p>
      )}

      {items.map((item) => (
        <div className="card" key={item.id}>
          <h3>
            #{item.id} · {item.customerName}
          </h3>

          <p>Số điện thoại: {item.phone}</p>
          <p>Số khách: {item.guestCount}</p>

          <p>
            Giờ đến:{' '}
            {new Date(item.arrivalTime).toLocaleString('vi-VN')}
          </p>

          <p>
            Bàn:{' '}
            {item.tables
              .map((t) => t.table?.code ?? t.tableId)
              .join(', ')}
          </p>

          <p>
            Trạng thái: {statusText[item.status] ?? item.status}
          </p>

          {item.note && <p>Ghi chú: {item.note}</p>}

          {item.status === 'BOOKED' && (
            <button
              disabled={busy}
              onClick={() => void checkIn(item.id)}
            >
              Nhận khách
            </button>
          )}
        </div>
      ))}
    </section>
  )
}