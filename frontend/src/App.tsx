import { type FormEvent, useEffect, useState } from 'react'
import { api, getToken, roleName, setToken, type User } from './api'
import { CashierCancel, StationCancelPanel } from './Cancel'
import { Accounts, AuditLog, Params } from './Admin'
import { FloorPlan } from './Floor'
import { ApproveShifts, CashClosing, EndShift, PendingHandovers, PinApproval } from './Handover'
import { PaymentPage } from './PaymentPage'
import { realtimeClient, type RealtimeStatus, useRealtimeStatus } from './realtime'
import { ReturnConfirmPanel } from './Returns'
import { ServeScreen } from './Serve'
import { MenuAdmin, ReadyLines, StationTickets, WaiterOrder } from './Tv3'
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
  const [view, setView] = useState<'home' | 'payment' | 'accounts' | 'params' | 'audit'>('home')
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [floorRev, setFloorRev] = useState(0)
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

  const logout = <button onClick={() => { realtimeClient.disconnect(); onLogout() }}>Đăng xuất</button>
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
  return (
    <div className="card wide">
      <h1>{roleName[user.role]}</h1>
      <p>Xin chào {user.fullName}. Ca bắt đầu lúc {new Date(shift.startedAt).toLocaleTimeString('vi-VN')}. ({wsStatusLabel[wsStatus]})</p>
      {user.role === 'QUAN_CA' && (
        <nav className="row">
          {(['home', 'payment', 'accounts', 'params', 'audit'] as const).map((v) => (
            <button key={v} className={view === v ? '' : 'secondary'} onClick={() => setView(v)}>
              {{ home: 'Ca', payment: 'Thanh toán', accounts: 'Tài khoản', params: 'Tham số', audit: 'Nhật ký' }[v]}
            </button>
          ))}
        </nav>
      )}
      {view === 'accounts' && <Accounts />}
      {view === 'params' && <Params />}
      {view === 'audit' && <AuditLog shiftStart={shift.startedAt} />}
      {view === 'home' && (user.role === 'PHUC_VU' || user.role === 'QUAN_CA') && <ServeScreen areaIds={shift.areas.map((a) => a.areaId)} />}
      {view === 'home' && (user.role === 'PHUC_VU' || user.role === 'QUAN_CA') && <FloorPlan onChange={() => setFloorRev((n) => n + 1)} />}
      {view === 'home' && user.role === 'PHUC_VU' && (
        <>
          <WaiterOrder key={floorRev} />
          <ReadyLines />
        </>
      )}
      {view === 'home' && user.role === 'THU_NGAN' && <CashierCancel />}
      {view === 'home' && user.role === 'BEP' && <StationTickets station="KITCHEN" />}
      {view === 'home' && user.role === 'BEP' && <StationCancelPanel station="KITCHEN" />}
      {view === 'home' && user.role === 'QUAY_BIA' && <StationTickets station="BAR" />}
      {view === 'home' && user.role === 'QUAY_BIA' && <StationCancelPanel station="BAR" />}
      {view === 'home' && (user.role === 'QUAY_BIA' || user.role === 'QUAN_CA') && <ReturnConfirmPanel />}
      {view === 'home' && user.role === 'QUAN_CA' && <MenuAdmin />}
      {view === 'home' && <PendingHandovers user={user} />}
      {view === 'home' && user.role === 'QUAN_CA' && <ApproveShifts />}
      {(view === 'payment' || user.role === 'THU_NGAN' || user.role === 'PHUC_VU') && <PaymentPage canCollect={user.role !== 'PHUC_VU'} />}
      <button className="secondary" onClick={() => setEnding(true)}>{user.role === 'THU_NGAN' ? 'Chốt ca' : 'Kết thúc ca'}</button>
      {logout}
    </div>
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
