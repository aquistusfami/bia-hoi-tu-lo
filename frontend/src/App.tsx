import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api, getToken, type LoginResponse, recentUsers, rememberUser, roleName, setToken, type User } from './api'
import { StationCancelPanel } from './Cancel'
import { Accounts, AuditLog, Params } from './Admin'
import { Finance } from './Finance'
import { FloorPlan } from './Floor'
import { Keypad } from './Keypad'
import { ApproveShifts, CashClosing, EndShift, PendingHandovers, ClosureStatus } from './Handover'
import { PaymentPage } from './PaymentPage'
import { realtimeClient, type RealtimeStatus, useRealtimeEvent, useRealtimeStatus } from './realtime'
import { Reservations } from './Reservations'
import { ReturnConfirmPanel } from './Returns'
import { ServeScreen } from './Serve'
import { TableAdmin } from './TableAdmin'
import { MenuAdmin } from './MenuAdmin'
import { StationTickets } from './StationTickets'
import { type TypedNotes, WaiterOrder } from './WaiterOrder'
import { QrTracking } from './QrTracking'
import { useReadyAlert } from './ready-alert'


// UC-G01: màn hình đăng nhập (LoginForm «boundary»). Đăng nhập xong mở màn hình theo vai trò.
// Có `current` thì là màn khóa (A8): người đang dùng mở lại bằng PIN hoặc mật khẩu, người khác đổi vào bằng PIN (A6).
function LoginForm({ onLogin, current, onLogout }: { onLogin: (r: LoginResponse) => void; current?: User; onLogout?: () => void }) {
  const people = [...(current ? [{ username: current.username, fullName: current.fullName }] : []), ...recentUsers().filter((r) => r.username !== current?.username)]
  const [mode, setMode] = useState<'pin' | 'password'>(people.length ? 'pin' : 'password')
  const [who, setWho] = useState(people[0]?.username ?? '')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      const r = mode === 'pin'
        ? await api<LoginResponse>('/auth/login-pin', { method: 'POST', body: JSON.stringify({ username: who, pin }) })
        : await api<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) })
      onLogin(r)
    } catch (err) {
      setPin('')
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>{current ? 'Màn hình đã khóa' : <img className="logo" src="/logo.svg" alt="Bia hơi Tự Lo" />}</h1>
      {current && <p className="hint">Không thao tác quá lâu nên màn hình tự khóa. Dữ liệu đang nhập vẫn được giữ.</p>}
      {mode === 'pin' ? (
        <>
          <div className="chips who" role="group" aria-label="Nhân viên">
            {people.map((p) => (
              <button key={p.username} type="button" className="chip" aria-pressed={p.username === who} disabled={busy} onClick={() => { setWho(p.username); setPin('') }}>
                {p.fullName}
              </button>
            ))}
          </div>
          <label>
            PIN
            <input key={who} name="pin" type="password" inputMode="none" pattern="\d{4,6}" maxLength={6} autoComplete="off" autoFocus required value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
          </label>
          <Keypad label="Bàn phím nhập PIN" value={pin} maxLength={6} disabled={busy} onChange={setPin} />
        </>
      ) : (
        <>
          <label>
            Tên đăng nhập
            <input name="username" autoComplete="username" autoCapitalize="none" defaultValue={current?.username} required />
          </label>
          <label>
            Mật khẩu
            <input name="password" type="password" autoComplete="current-password" autoFocus={!!current} required />
          </label>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Đang đăng nhập…' : current && who === current.username && mode === 'pin' ? 'Mở khóa' : 'Đăng nhập'}</button>
      {people.length > 0 && (
        <button type="button" className="secondary" disabled={busy} onClick={() => { setMode(mode === 'pin' ? 'password' : 'pin'); setPin(''); setError('') }}>
          {mode === 'pin' ? 'Dùng mật khẩu' : 'Dùng PIN'}
        </button>
      )}
      {onLogout && <button type="button" className="secondary" disabled={busy} onClick={onLogout}>Đăng xuất</button>}
    </form>
  )
}

// UC-G01 A8, BR-G03: không thao tác quá P10 phút thì khóa màn hình.
function useIdleLock(active: boolean, minutes: number, onIdle: () => void) {
  useEffect(() => {
    if (!active || minutes <= 0) return
    const ms = minutes * 60_000
    let timer = window.setTimeout(onIdle, ms)
    const reset = () => { window.clearTimeout(timer); timer = window.setTimeout(onIdle, ms) }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => { window.clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, reset)) }
  }, [active, minutes, onIdle])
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
      {takesAreas && areas.length > 0 && <h2>Khu vực phụ trách</h2>}
      {takesAreas && areas.map((a) => (
        <label key={a.id} className="choice">
          <input
            type="checkbox"
            disabled={a.holder?.status === 'OPEN'} // A4
            checked={picked.includes(a.id)}
            onChange={(e) => setPicked(e.target.checked ? [...picked, a.id] : picked.filter((id) => id !== a.id))}
          />
          {a.name}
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

interface LateLine { lineId: number; station: 'KITCHEN' | 'BAR'; menuItemName: string; tableCodes: string[]; thresholdMinutes: number }

// Màn hình chính theo vai trò: mỗi nhóm thay phần thân bằng màn hình của mình.
function Home({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [shift, setShift] = useState<Shift | null | undefined>(undefined)
  const [ending, setEnding] = useState(false)
  const [ended, setEnded] = useState<number | null>(null)
  const [view, setView] = useState<View>(viewsFor[user.role][0])
  const [excessAlert, setExcessAlert] = useState(false)
  useRealtimeEvent('TRANSFER_EXCESS', useCallback(() => setExcessAlert(true), []))
  // BR-B09: có món vừa quá giờ hoặc vừa nối mạng lại thì tải cả danh sách, nên quản ca đăng nhập muộn vẫn thấy.
  const [late, setLate] = useState<LateLine[]>([])
  const lateSeen = useRef(new Set<number>()) // đã bấm "Đã biết"
  const isSupervisor = user.role === 'QUAN_CA'
  const loadLate = useCallback(() => {
    if (isSupervisor) api<LateLine[]>('/overdue-lines').then((rows) => setLate(rows.filter((l) => !lateSeen.current.has(l.lineId)))).catch(() => {})
  }, [isSupervisor])
  useRealtimeEvent('dispatch.overdue', loadLate)
  // Máy chủ chỉ báo mỗi món một lần, nên lần tải bị lỗi phải có lần sau bù.
  useEffect(() => {
    const timer = setInterval(loadLate, 60_000)
    return () => clearInterval(timer)
  }, [loadLate])
  useRealtimeEvent('reconnected', loadLate)
  const areaIds = shift?.areas.map((a) => a.areaId) ?? []
  const canServe = !!shift && viewsFor[user.role].includes('serve')
  const { waiting: readyCount, fresh: justReady, undone: readyUndone, dismiss: dismissReady, dismissUndone } = useReadyAlert(canServe, areaIds)
  const [servingDetail, setServingDetail] = useState(false)
  const [serveRev, setServeRev] = useState(0)
  const [typedNotes, setTypedNotes] = useState<TypedNotes>({}) // ghi chú gõ dở còn nguyên khi sang màn khác rồi quay lại
  const onReadyList = view === 'serve' && !servingDetail
  useEffect(() => { if (onReadyList && justReady.length) dismissReady() }, [onReadyList, justReady, dismissReady])
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [floorRev, setFloorRev] = useState(0)
  const [orderSession, setOrderSession] = useState<number | undefined>()
  const wsStatus = useRealtimeStatus()

  useEffect(() => {
    api<{ shift: Shift | null }>('/shifts/current')
      .then((r) => setShift(r.shift))
      .catch((e: Error) => setLoadError(e.message || 'Không tải được ca hiện tại'))
  }, [attempt])

  useEffect(() => {
    realtimeClient.connectStaff()
    return () => realtimeClient.disconnect()
  }, [user.id])

  const logout = <button className="secondary" onClick={() => { realtimeClient.disconnect(); onLogout() }}>Đăng xuất</button>
  if (ended) return (
    <div className="card">
      <ClosureStatus shiftId={ended} onRecount={() => { setEnded(null); setEnding(true) }} />
      {logout}
    </div>
  )
  if (loadError)
    return (
      <div className="card">
        <p role="alert">Không tải được ca hiện tại: {loadError}</p>
        <button onClick={() => { setLoadError(''); setAttempt((n) => n + 1) }}>Thử lại</button> {logout}
      </div>
    )
  if (shift === undefined) return null
  if (!shift) {
    if (user.role !== 'QUAN_CA') return <ReceiveShift user={user} onReceived={setShift} />
    return (
      <div className="card wide">
        <div className="row">
          <button className="secondary" onClick={() => setView(view === 'finance' ? 'floor' : 'finance')}>
            {view === 'finance' ? 'Về nhận ca' : 'Doanh thu và thuế suất'}
          </button>
          {logout}
        </div>
        {view === 'finance' ? <Finance onDuty={false} /> : <ReceiveShift user={user} onReceived={setShift} />}
      </div>
    )
  }
  const done = (id: number) => { setEnding(false); setEnded(id) }
  // UC-F02 A3: thu ngân kết thúc ca bằng chốt ca (UC-F03).
  if (ending && user.role === 'THU_NGAN') return <CashClosing onDone={done} onCancel={() => setEnding(false)} />
  if (ending) return <EndShift role={user.role} onDone={done} onCancel={() => setEnding(false)} />
  const views = viewsFor[user.role]
  const current = views.includes(view) ? view : views[0]
  return (
    <div className="app">
      <header className="topbar">
        <img src="/favicon.svg" alt="" width="36" height="36" />
        <div className="brand">
          <b>Bia hơi Tự Lo</b>
          <span>{roleName[user.role]} · {user.fullName}</span>
        </div>
        <span className={`conn ${wsStatus}`} title={`Ca bắt đầu lúc ${new Date(shift.startedAt).toLocaleTimeString('vi-VN')}`}>
          <span className="dot" aria-hidden="true" />{wsStatusLabel[wsStatus]}
        </span>
      </header>
      <nav className={views.length > 6 ? 'appnav extended' : 'appnav'} aria-label="Chức năng">
        {views.map((v) => (
          <button key={v} type="button" aria-current={current === v ? 'page' : undefined} onClick={() => setView(v)}
            aria-label={v === 'serve' && readyCount > 0 ? `${viewInfo[v].label}, ${readyCount} phần chờ mang ra` : undefined}>
            <Icon name={viewInfo[v].icon} />
            {viewInfo[v].label}
            {v === 'serve' && readyCount > 0 && <span className="nav-badge">{readyCount}</span>}
          </button>
        ))}
        {views.length > 6 && (
          <>
            <button type="button" className="more-trigger" data-active={views.indexOf(current) >= 4} popoverTarget="more-views" aria-label="Thêm chức năng">
              <Icon name="list" />
              Thêm
            </button>
            <div id="more-views" popover="auto" aria-label="Chức năng khác">
              {views.slice(4).map((v) => (
                <button key={v} type="button" popoverTarget="more-views" popoverTargetAction="hide"
                  aria-current={current === v ? 'page' : undefined} onClick={() => setView(v)}>
                  <Icon name={viewInfo[v].icon} />
                  {viewInfo[v].label}
                </button>
              ))}
            </div>
          </>
        )}
      </nav>
      <div className="workspace">
        {/* BR-B09: món xong hoặc vừa báo chưa xong thì báo ở mọi màn. */}
        {((!onReadyList && justReady.length > 0) || readyUndone.length > 0) && (
          <div className="ready-alert" role="status">
            {readyUndone.length > 0 ? (
              <>
                <div>
                  <b>Bàn {readyUndone.at(-1)!.tableCodes.join(', ')}</b>: {readyUndone.at(-1)!.menuItemName} {readyUndone.at(-1)!.qtyLeft > 0 ? `mới xong ${readyUndone.at(-1)!.qtyLeft} ${readyUndone.at(-1)!.saleUnitName}, phần còn lại chưa xong` : 'chưa xong, đừng ra lấy vội'}
                  {readyUndone.length > 1 && ` và ${readyUndone.length - 1} món khác`}
                </div>
                <button type="button" className="secondary" aria-label="Đã biết" onClick={dismissUndone}>✕</button>
              </>
            ) : (
              <>
                <div>
                  <b>Bàn {justReady.at(-1)!.tableCodes.join(', ')}</b>: {justReady.at(-1)!.menuItemName} đã xong
                  {justReady.length > 1 && ` và ${justReady.length - 1} món khác`}
                </div>
                <button type="button" onClick={() => { dismissReady(); setServeRev((n) => n + 1); setView('serve') }}>Mang món</button>
                <button type="button" className="secondary" aria-label="Đã biết" onClick={dismissReady}>✕</button>
              </>
            )}
          </div>
        )}
        {user.role === 'QUAN_CA' && excessAlert && (
          <div className="row notice" role="status">
            Có chuyển khoản dư. Xem mục Hoàn tiền dư trong Tài chính.
            <button className="secondary" onClick={() => setExcessAlert(false)}>Đã biết</button>
          </div>
        )}
        {late.length > 0 && (
          <div className="row notice" role="status">
            <div>
              {late.map((l) => (
                <div key={l.lineId}>
                  Món chờ lâu: bàn {l.tableCodes.join(', ')}, {l.menuItemName} ({l.station === 'BAR' ? 'quầy bia' : 'bếp'}), quá {l.thresholdMinutes} phút chưa xong.
                </div>
              ))}
            </div>
            <button className="secondary" onClick={() => { for (const l of late) lateSeen.current.add(l.lineId); setLate([]) }}>Đã biết</button>
          </div>
        )}
        {current === 'floor' && (
          <FloorPlan
            areaIds={areaIds}
            onChange={() => setFloorRev((n) => n + 1)}
            onOpenSession={(id) => { setOrderSession(id); setView(views.includes('order') ? 'order' : 'payment') }}
          />
        )}
        {current === 'reservations' && <Reservations />}
        {current === 'order' && <WaiterOrder key={`${floorRev}-${orderSession}`} userId={user.id} initialSessionId={orderSession} notes={[typedNotes, setTypedNotes]} />}
        {current === 'serve' && <ServeScreen key={serveRev} areaIds={areaIds} onDetail={setServingDetail} />}
        {current === 'station' && (
          <StationCancelPanel station={user.role === 'QUAY_BIA' ? 'BAR' : 'KITCHEN'} />
        )}
        {/* Giữ chạy cả khi sang màn khác để có món mới vẫn kêu chuông. */}
        {views.includes('station') && (
          <div hidden={current !== 'station'}><StationTickets station={user.role === 'QUAY_BIA' ? 'BAR' : 'KITCHEN'} /></div>
        )}
        {current === 'returns' && <ReturnConfirmPanel />}
        {current === 'payment' && <PaymentPage key={orderSession} canCollect={user.role !== 'PHUC_VU'} isSupervisor={user.role === 'QUAN_CA'} initialSessionId={views.includes('order') ? undefined : orderSession} />}
        {current === 'menu' && <MenuAdmin />}
        {current === 'tables' && <TableAdmin />}
        {current === 'accounts' && <Accounts />}
        {current === 'finance' && <Finance onDuty />}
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

type View = 'floor' | 'reservations' | 'order' | 'serve' | 'station' | 'returns' | 'payment' | 'menu' | 'tables' | 'accounts' | 'finance' | 'params' | 'audit' | 'shift'
const viewsFor: Record<User['role'], View[]> = {
  PHUC_VU: ['floor', 'reservations', 'order', 'serve', 'payment', 'shift'],
  BEP: ['station', 'shift'],
  QUAY_BIA: ['station', 'returns', 'shift'],
  THU_NGAN: ['payment', 'floor', 'reservations', 'shift'], // thu ngân cũng mở phiên, dọn bàn (SessionLifecyclePolicy)
  QUAN_CA: ['floor', 'reservations', 'serve', 'payment', 'returns', 'finance', 'menu', 'tables', 'accounts', 'params', 'audit', 'shift'],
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
  finance: { label: 'Tài chính', icon: 'chart' },
  params: { label: 'Tham số', icon: 'sliders' },
  audit: { label: 'Nhật ký', icon: 'clock' },
  shift: { label: 'Ca', icon: 'user' },
}

// Bộ biểu tượng nét 2px, vẽ tay cho đủ các mục điều hướng.
type IconName = 'chart' | 'grid' | 'calendar' | 'note' | 'bell' | 'fire' | 'undo' | 'cash' | 'list' | 'table' | 'users' | 'sliders' | 'clock' | 'user'
const iconPaths: Record<IconName, string> = {
  chart: 'M3 3v18h18M8 16v-5M13 16V6M18 16V9',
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

const LOCKED = 'locked'
function readLocked() {
  try { return sessionStorage.getItem(LOCKED) === '1' } catch { return false }
}
function writeLocked(v: boolean) {
  try {
    if (v) sessionStorage.setItem(LOCKED, '1')
    else sessionStorage.removeItem(LOCKED)
  } catch { /* bỏ qua */ }
}

function AuthenticatedApp() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!getToken())
  const [idleMinutes, setIdleMinutes] = useState(0)
  // BR-G03: giữ trạng thái khóa qua F5, nếu không tải lại trang là vào thẳng tài khoản cũ mà không cần PIN.
  const [locked, setLockedState] = useState(() => readLocked())
  const setLocked = useCallback((v: boolean) => { writeLocked(v); setLockedState(v) }, [])
  const lock = useCallback(() => setLocked(true), [setLocked])
  useIdleLock(!!user && !locked, idleMinutes, lock)

  useEffect(() => {
    if (!getToken()) return
    api<User & { idleLockMinutes: number }>('/auth/me')
      .then(({ idleLockMinutes, ...u }) => { setUser(u); setIdleMinutes(idleLockMinutes) })
      .catch(() => setToken(null))
      .finally(() => setReady(true))
  }, [])

  function signedIn(r: LoginResponse) {
    setToken(r.accessToken)
    rememberUser(r.user)
    setIdleMinutes(r.idleLockMinutes)
    setLocked(false)
    setUser(r.user) // người khác mở khóa (A6) thì Home dựng lại theo tài khoản mới, phiên cũ kết thúc
  }
  function logout() {
    realtimeClient.disconnect()
    setToken(null)
    setLocked(false)
    setUser(null)
  }

  if (!ready) return null
  if (!user) return <main><LoginForm onLogin={signedIn} /></main>
  return (
    <main>
      <div className="lockable" inert={locked}>
        <Home key={user.id} user={user} onLogout={logout} />
      </div>
      {locked && (
        <div className="lock-screen" role="dialog" aria-modal="true" aria-label="Màn hình đã khóa">
          <LoginForm current={user} onLogin={signedIn} onLogout={logout} />
        </div>
      )}
    </main>
  )
}
