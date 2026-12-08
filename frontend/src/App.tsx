import { type FormEvent, useEffect, useState } from 'react'
import { api, getToken, type Role, setToken, type User } from './api'
import { realtimeClient, type RealtimeStatus, useRealtimeStatus } from './realtime'

const roleName: Record<Role, string> = {
  PHUC_VU: 'Phục vụ',
  BEP: 'Bếp',
  QUAY_BIA: 'Quầy bia',
  THU_NGAN: 'Thu ngân',
  QUAN_CA: 'Quản ca',
}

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

const wsStatusLabel: Record<RealtimeStatus, string> = {
  disconnected: 'Chưa kết nối',
  connecting: 'Đang kết nối…',
  connected: 'Trực tuyến',
  reconnecting: 'Đang kết nối lại…',
}

// Màn hình chính theo vai trò: mỗi nhóm thay phần thân bằng màn hình của mình.
function Home({ user, onLogout }: { user: User; onLogout: () => void }) {
  const wsStatus = useRealtimeStatus()

  useEffect(() => {
    realtimeClient.connectStaff()
    return () => realtimeClient.disconnect()
  }, [user.id])

  return (
    <div className="card">
      <h1>{roleName[user.role]}</h1>
      <p>Xin chào {user.fullName}. ({wsStatusLabel[wsStatus]})</p>
      <button onClick={() => { realtimeClient.disconnect(); onLogout() }}>Đăng xuất</button>
    </div>
  )
}

export default function App() {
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
