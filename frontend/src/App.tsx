import { type FormEvent, useEffect, useState } from 'react'
import { api, getToken, roleName, setToken, type User } from './api'
import { CashierCancel, StationCancelPanel } from './Cancel'
import { Accounts, AuditLog, Params } from './Admin'
import { FloorPlan } from './Floor'
import { ApproveShifts, CashClosing, EndShift, PendingHandovers, PinApproval } from './Handover'
import { PaymentPage } from './PaymentPage'
import { realtimeClient, type RealtimeStatus, useRealtimeStatus } from './realtime'
import { Reservations } from './Reservations'
import { ReturnConfirmPanel } from './Returns'
import { ServeScreen } from './Serve'
import { TableAdmin } from './TableAdmin'
import { MenuAdmin } from './MenuAdmin'
import { ReadyLines } from './ReadyLines'
import { StationTickets } from './StationTickets'
import { WaiterOrder } from './WaiterOrder'
import { QrTracking } from './QrTracking'


// UC-G01: màn hình đăng nhập (LoginForm «boundary»). Đăng nhập xong mở màn hình theo vai trò.
function LoginForm({ onLogin }: { onLogin: (u: User) => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      const r = await api<{ accessToken: string; user: User }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: form.get('username'), password: form.get('password') }),
      })
      setToken(r.accessToken)
      onLogin(r.user)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>Bia hơi Tự Lo</h1>
      <label>
        Tên đăng nhập
        <input name="username" autoComplete="username" autoCapitalize="none" required />
      </label>
      <label>
        Mật khẩu
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
    </form>
  )
}

interface Shift { id: number; startedAt: string; areas: { areaId: number }[] }
interface AreaState { id: number; name: string; holder: { status: 'OPEN' | 'HANDED_OVER'; staffName: string } | null }

// UC-F01: nhận ca, nhận khu vực. Chưa có ca mở thì chưa vào màn hình làm việc (BR-F01).
function ReceiveShift({ user, onReceived }: { user: User; onReceived: (s: Shift) => void }) {
  const takesAreas = user.role === 'PHUC_VU' || user.role === 'QUAN_CA' // A1
  const [areas, setAreas] = useState<AreaState[]>([])
  const [picked, setPicked] = useState<number[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (takesAreas) api<AreaState[]>('/shifts/areas').then(setAreas).catch((e) => setError(e.message))
  }, [takesAreas])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await api<{ shift: Shift }>('/shifts', { method: 'POST', body: JSON.stringify({ areaIds: picked }) })
      onReceived(r.shift)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>Nhận ca</h1>
      {takesAreas && areas.map((a) => (
        <label key={a.id}>
          <input
            type="checkbox"
            disabled={a.holder?.status === 'OPEN'} // A4
            checked={picked.includes(a.id)}
            onChange={(e) => setPicked(e.target.checked ? [...picked, a.id] : picked.filter((id) => id !== a.id))}
          />
          {' '}{a.name}
          {a.holder && ` (${a.holder.status === 'OPEN' ? `đang do ${a.holder.staffName} phụ trách` : 'chờ bàn giao'})`}
        </label>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Đang nhận ca…' : 'Xác nhận nhận ca'}</button>
    </form>
  )
}

const wsStatusLabel: Record<RealtimeStatus, string> = {
  disconnected: 'Chưa kết nối',
  connecting: 'Đang kết nối…',
  connected: 'Trực tuyến',
  reconnecting: 'Đang kết nối lại…',
}

// Màn hình chính theo vai trò: mỗi nhóm thay phần thân bằng màn hình của mình.
function Home({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [shift, setShift] = useState<Shift | null | undefined>(undefined)
  const [ending, setEnding] = useState(false)
  const [ended, setEnded] = useState<number | null>(null)
  const [view, setView] = useState<View>('floor')
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [floorRev, setFloorRev] = useState(0)
  const [orderSession, setOrderSession] = useState<number | undefined>()
  const wsStatus = useRealtimeStatus()

  useEffect(() => {
    setLoadError('')
    api<{ shift: Shift | null }>('/shifts/current')
      .then((r) => setShift(r.shift))
      .catch((e: Error) => setLoadError(e.message || 'Không tải được ca hiện tại'))
  }, [attempt])

  useEffect(() => {
    realtimeClient.connectStaff()
    return () => realtimeClient.disconnect()
  }, [user.id])

  const logout = <button className="secondary" onClick={() => { realtimeClient.disconnect(); onLogout() }}>Đăng xuất</button>
  if (ended) return <div className="card"><h1>Đã gửi bàn giao</h1><p>Chờ quản ca duyệt kết thúc ca.</p><PinApproval shiftId={ended} />{logout}</div>
  if (loadError)
    return (
      <div className="card">
        <p role="alert">Không tải được ca hiện tại: {loadError}</p>
        <button onClick={() => setAttempt((n) => n + 1)}>Thử lại</button> {logout}
      </div>
    )
  if (shift === undefined) return null
  if (!shift) return <ReceiveShift user={user} onReceived={setShift} />
  const done = (id: number) => { setEnding(false); setEnded(id) }
  // UC-F02 A3: thu ngân kết thúc ca bằng chốt ca (UC-F03).
  if (ending && user.role === 'THU_NGAN') return <CashClosing onDone={done} onCancel={() => setEnding(false)} />
  if (ending) return <EndShift onDone={done} onCancel={() => setEnding(false)} />
  const views = viewsFor[user.role]
  const current = views.includes(view) ? view : views[0]
  const areaIds = shift.areas.map((a) => a.areaId)
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <b>Bia hơi Tự Lo</b>
          <span>{roleName[user.role]} · {user.fullName}</span>
        </div>
        <span className={`conn ${wsStatus}`} title={`Ca bắt đầu lúc ${new Date(shift.startedAt).toLocaleTimeString('vi-VN')}`}>
          <span className="dot" aria-hidden="true" />{wsStatusLabel[wsStatus]}
        </span>
      </header>
      <nav className="appnav" aria-label="Chức năng">
        {views.map((v) => (
          <button key={v} type="button" aria-current={current === v ? 'page' : undefined} onClick={() => setView(v)}>
            <Icon name={viewInfo[v].icon} />
            {viewInfo[v].label}
          </button>
        ))}
      </nav>
      <div className="workspace">
        {current === 'floor' && (
          <FloorPlan
            onChange={() => setFloorRev((n) => n + 1)}
            onOpenSession={(id) => { setOrderSession(id); setView(views.includes('order') ? 'order' : 'payment') }}
          />
        )}
        {current === 'reservations' && <Reservations />}
        {current === 'order' && <WaiterOrder key={`${floorRev}-${orderSession}`} userId={user.id} initialSessionId={orderSession} />}
        {current === 'serve' && (
          <>
            <ServeScreen areaIds={areaIds} />
            {user.role === 'PHUC_VU' && <ReadyLines />}
          </>
        )}
        {current === 'station' && (
          <>
            <StationTickets station={user.role === 'QUAY_BIA' ? 'BAR' : 'KITCHEN'} />
            <StationCancelPanel station={user.role === 'QUAY_BIA' ? 'BAR' : 'KITCHEN'} />
          </>
        )}
        {current === 'returns' && <ReturnConfirmPanel />}
        {current === 'payment' && <PaymentPage key={orderSession} canCollect={user.role !== 'PHUC_VU'} isSupervisor={user.role === 'QUAN_CA'} initialSessionId={views.includes('order') ? undefined : orderSession} />}
        {current === 'payment' && user.role === 'THU_NGAN' && <CashierCancel />}
        {current === 'menu' && <MenuAdmin />}
        {current === 'tables' && <TableAdmin />}
        {current === 'accounts' && <Accounts />}
        {current === 'params' && <Params />}
        {current === 'audit' && <AuditLog shiftStart={shift.startedAt} />}
        {current === 'shift' && (
          <>
            <section>
              <h2>Ca làm việc</h2>
              <p className="muted">Bắt đầu lúc {new Date(shift.startedAt).toLocaleTimeString('vi-VN')}.</p>
              <div className="row">
                <button onClick={() => setEnding(true)}>{user.role === 'THU_NGAN' ? 'Chốt ca' : 'Kết thúc ca'}</button>
                {logout}
              </div>
            </section>
            <PendingHandovers user={user} />
            {user.role === 'QUAN_CA' && <ApproveShifts />}
          </>
        )}
      </div>
    </div>
  )
}

type View = 'floor' | 'reservations' | 'order' | 'serve' | 'station' | 'returns' | 'payment' | 'menu' | 'tables' | 'accounts' | 'params' | 'audit' | 'shift'
const viewsFor: Record<User['role'], View[]> = {
  PHUC_VU: ['floor', 'reservations', 'order', 'serve', 'payment', 'shift'],
  BEP: ['station', 'shift'],
  QUAY_BIA: ['station', 'returns', 'shift'],
  THU_NGAN: ['payment', 'floor', 'reservations', 'shift'], // thu ngân cũng mở phiên, dọn bàn (SessionLifecyclePolicy)
  QUAN_CA: ['floor', 'reservations', 'serve', 'payment', 'returns', 'menu', 'tables', 'accounts', 'params', 'audit', 'shift'],
}
const viewInfo: Record<View, { label: string; icon: IconName }> = {
  floor: { label: 'Sơ đồ bàn', icon: 'grid' },
  reservations: { label: 'Đặt bàn', icon: 'calendar' },
  order: { label: 'Gọi món', icon: 'note' },
  serve: { label: 'Mang món', icon: 'bell' },
  station: { label: 'Phiếu', icon: 'fire' },
  returns: { label: 'Trả đồ', icon: 'undo' },
  payment: { label: 'Thanh toán', icon: 'cash' },
  menu: { label: 'Thực đơn', icon: 'list' },
  tables: { label: 'Bàn', icon: 'table' },
  accounts: { label: 'Tài khoản', icon: 'users' },
  params: { label: 'Tham số', icon: 'sliders' },
  audit: { label: 'Nhật ký', icon: 'clock' },
  shift: { label: 'Ca', icon: 'user' },
}

// Bộ biểu tượng nét 2px, vẽ tay cho đủ các mục điều hướng.
type IconName = 'grid' | 'calendar' | 'note' | 'bell' | 'fire' | 'undo' | 'cash' | 'list' | 'table' | 'users' | 'sliders' | 'clock' | 'user'
const iconPaths: Record<IconName, string> = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v6M16 3v6',
  note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  fire: 'M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.5 2-5 1 1.5 2 2 2 2s-.5-4 1-7z',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  cash: 'M3 6h18v12H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6 9.5v5M18 9.5v5',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  table: 'M3 8h18M5 8v11M19 8v11M3 5h18v3H3z',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21a8 8 0 0 1 16 0',
}
function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={iconPaths[name]} />
    </svg>
  )
}

export default function App() {
  const qrPath = window.location.pathname.match(/^\/qr\/([A-Za-z0-9_-]+)\/?$/)
  if (window.location.pathname.startsWith('/qr/')) {
    return <main><QrTracking token={qrPath?.[1] ?? ''} /></main>
  }
  return <AuthenticatedApp />
}

function AuthenticatedApp() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!getToken())

  useEffect(() => {
    if (!getToken()) return
    api<User>('/auth/me')
      .then(setUser)
      .catch(() => setToken(null))
      .finally(() => setReady(true))
  }, [])

  if (!ready) return null
  return (
    <main>
      {user ? (
        <Home user={user} onLogout={() => { setToken(null); setUser(null) }} />
      ) : (
        <LoginForm onLogin={setUser} />
      )}
    </main>
  )
}
