import { type FormEvent, Fragment, useCallback, useEffect, useState } from 'react'
import { actionName, fields, paramGroups, targetName } from './admin-labels'
import { fold } from './search'
import { api, type Role, roleName } from './api'

// Màn hình quản ca: UC-G02 tài khoản, UC-G03 tham số P, UC-G05 nhật ký. Backend kiểm quyền (BR-G01).
const roles = Object.keys(roleName) as Role[]

function useList<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => api<T>(path).then(setData).catch((e) => setError(e.message)), [path])
  useEffect(() => { load() }, [load])
  return { data, error, setError, load }
}

interface Account { id: number; username: string; fullName: string; role: Role; status: 'ACTIVE' | 'DISABLED'; lockedUntil: string | null; hasPin: boolean }

export function Accounts() {
  const { data, error, setError, load } = useList<Account[]>('/accounts')
  const [query, setQuery] = useState('')
  const accounts = data?.filter((a) => fold(`${a.username} ${a.fullName} ${roleName[a.role]}`).includes(fold(query.trim())))
  const [form, setForm] = useState({ username: '', fullName: '', role: 'PHUC_VU' as Role, password: '', pin: '' })

  async function run(p: Promise<unknown>) {
    setError('')
    try { await p; load() } catch (e) { setError((e as Error).message) }
  }
  const patch = (id: number, body: object) => run(api(`/accounts/${id}`, { method: 'PATCH', body: JSON.stringify(body) }))
  const reset = (id: number, body: object) => run(api(`/accounts/${id}/reset`, { method: 'POST', body: JSON.stringify(body) }))
  function askReset(a: Account, key: 'password' | 'pin') {
    const v = prompt(key === 'pin' ? `PIN mới cho ${a.username} (4–6 chữ số)` : `Mật khẩu mới cho ${a.username}`)
    if (v) reset(a.id, { [key]: v })
  }
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    run(api('/accounts', { method: 'POST', body: JSON.stringify({ ...form, pin: form.pin || undefined }) }).then(() =>
      setForm({ username: '', fullName: '', role: 'PHUC_VU', password: '', pin: '' })))
  }
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  return (
    <section className="admin-list">
      <h2>Tài khoản</h2>
      <input type="search" aria-label="Tìm tài khoản" placeholder="Tìm theo tên, tài khoản hoặc vai trò" value={query} onChange={(e) => setQuery(e.target.value)} />
      {accounts?.length === 0 && <p role="status">Không có tài khoản phù hợp.</p>}
      <table className="accounts">
        <thead><tr><th>Tên đăng nhập</th><th>Họ tên</th><th>Vai trò</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>
          {accounts?.map((a) => (
            <tr key={a.id}>
              <td><strong>{a.username}</strong></td>
              <td>{a.fullName}</td>
              <td>
                <select aria-label={`Vai trò của ${a.username}`} value={a.role} onChange={(e) => patch(a.id, { role: e.target.value })}>
                  {roles.map((r) => <option key={r} value={r}>{roleName[r]}</option>)}
                </select>
              </td>
              <td>
                {a.status === 'ACTIVE' ? 'Hoạt động' : 'Ngừng'}
                {a.lockedUntil && new Date(a.lockedUntil) > new Date() && ', đang khóa tạm'}
              </td>
              <td>
                <details className="disclosure">
                  <summary aria-label={`Thao tác với ${a.username}`}>Thao tác</summary>
                  <div className="row">
                    <button className="secondary" onClick={() => patch(a.id, { status: a.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE' })}>
                      {a.status === 'ACTIVE' ? 'Vô hiệu hóa' : 'Kích hoạt'}
                    </button>
                    {a.lockedUntil && <button className="secondary" onClick={() => reset(a.id, { unlock: true })}>Mở khóa</button>}
                    <button className="secondary" onClick={() => askReset(a, 'password')}>Đặt lại mật khẩu</button>
                    <button className="secondary" onClick={() => askReset(a, 'pin')}>{a.hasPin ? 'Đặt lại PIN' : 'Đặt PIN'}</button>
                  </div>
                </details>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="row" onSubmit={create}>
        <input required placeholder="Tên đăng nhập" aria-label="Tên đăng nhập" value={form.username} onChange={set('username')} />
        <input required placeholder="Họ tên" aria-label="Họ tên" value={form.fullName} onChange={set('fullName')} />
        <select aria-label="Vai trò" value={form.role} onChange={set('role')}>{roles.map((r) => <option key={r} value={r}>{roleName[r]}</option>)}</select>
        <input required type="password" placeholder="Mật khẩu (≥ 8 ký tự)" aria-label="Mật khẩu" value={form.password} onChange={set('password')} />
        <input inputMode="numeric" placeholder="PIN (4–6 số)" aria-label="PIN" value={form.pin} onChange={set('pin')} />
        <button>Thêm tài khoản</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

interface Param { code: string; name: string; value: Record<string, string | number | boolean>; readOnly: string | null }

function ParamRow({ p, onSaved }: { p: Param; onSaved: () => void }) {
  const [value, setValue] = useState(p.value)
  const [reason, setReason] = useState('')
  const [msg, setMsg] = useState('')
  const dirty = JSON.stringify(value) !== JSON.stringify(p.value)

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      await api(`/params/${p.code}`, { method: 'PUT', body: JSON.stringify({ value, reason }) })
      setReason('')
      setMsg('Đã lưu')
      onSaved()
    } catch (err) {
      setMsg((err as Error).message.replace(/\b[a-zA-Z]+\b/g, (key) => fields[key] ?? key))
    }
  }

  return (
    <form className="param" onSubmit={save} onChange={() => setMsg('')}>
      <strong>{p.name}</strong>
      {p.code === 'P13' && p.readOnly ? <p className="muted">Thuế suất được quản lý riêng theo từng nhóm và thời hạn.</p> : Object.entries(value).map(([k, v]) => (
        <label key={k} className={typeof v === 'boolean' ? 'inline' : undefined}>
          {fields[k] ?? k}
          {typeof v === 'boolean' ? (
            <input type="checkbox" disabled={!!p.readOnly} checked={v} onChange={(e) => setValue({ ...value, [k]: e.target.checked })} />
          ) : k === 'method' ? (
            <select disabled={!!p.readOnly} value={String(v)} onChange={(e) => setValue({ ...value, [k]: e.target.value })}>
              <option value="KHAU_TRU">Khấu trừ</option>
              <option value="TRUC_TIEP">Trực tiếp</option>
              {!['KHAU_TRU', 'TRUC_TIEP'].includes(String(v)) && <option>{v}</option>}
            </select>
          ) : (
            <input
              disabled={!!p.readOnly}
              type={typeof v === 'number' ? 'number' : k === 'reductionUntil' ? 'date' : 'text'}
              value={String(v)}
              onChange={(e) => setValue({ ...value, [k]: typeof v === 'number' ? Number(e.target.value) : e.target.value })}
            />
          )}
        </label>
      ))}
      {p.readOnly ? p.code !== 'P13' && <em>{p.readOnly}</em> : dirty && (
        <>
          <input required placeholder="Lý do" aria-label={`Lý do đổi ${p.name}`} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button>Lưu</button>
        </>
      )}
      {msg && <span role="status">{msg}</span>}
    </form>
  )
}

export function Params() {
  const { data, error, load } = useList<Param[]>('/params')
  const groups = { ...paramGroups, 'Khác': data?.filter((p) => !Object.values(paramGroups).flat().includes(p.code)).map((p) => p.code) ?? [] }
  return (
    <section>
      <h2>Tham số</h2>
      {Object.entries(groups).map(([title, codes]) => {
        const rows = data?.filter((p) => codes.includes(p.code))
        return rows?.length ? (
          <details key={title} className="disclosure" open={title === 'Đặt bàn'}>
            <summary>{title} ({rows.length})</summary>
            <div className="param-grid">
              {rows.map((p) => <ParamRow key={p.code} p={p} onSaved={load} />)}
            </div>
          </details>
        ) : null
      })}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}

interface AuditItem { id: string; at: string; actorId: number | null; approverId: number | null; device: string | null; action: string; target: string | null; before: unknown; after: unknown; reason: string | null }

export function AuditLog({ shiftStart }: { shiftStart: string }) {
  // Mặc định: nhật ký trong ca hiện tại (UC-G05 bước 1); input datetime-local dùng giờ địa phương.
  const start = new Date(shiftStart)
  const localStart = new Date(start.getTime() - start.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  const [filter, setFilter] = useState({ from: localStart, to: '', staffId: '', action: '', target: '', page: 1 })
  const [result, setResult] = useState<{ total: number; pageSize: number; items: AuditItem[] } | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState('')
  const { data: actions } = useList<string[]>('/audit/actions')
  const { data: accounts } = useList<Account[]>('/accounts')
  const name = (id: number | null) => (id ? accounts?.find((a) => a.id === id)?.fullName ?? `#${id}` : '')

  useEffect(() => {
    const q = new URLSearchParams()
    if (filter.from) q.set('from', new Date(filter.from).toISOString())
    if (filter.to) q.set('to', new Date(filter.to).toISOString())
    for (const k of ['staffId', 'action', 'target'] as const) if (filter[k]) q.set(k, filter[k])
    q.set('page', String(filter.page))
    let stale = false
    api<typeof result>(`/audit?${q}`).then((r) => { if (!stale) { setResult(r); setError('') } }).catch((e) => { if (!stale) { setResult(null); setError(e.message) } })
    return () => { stale = true }
  }, [filter])

  const set = (k: 'from' | 'to' | 'staffId' | 'action' | 'target') => (e: { target: { value: string } }) => setFilter({ ...filter, [k]: e.target.value, page: 1 })
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1

  return (
    <section className="admin-list">
      <h2>Nhật ký thao tác</h2>
      <div className="row">
        <label className="inline">Từ<input type="datetime-local" value={filter.from} onChange={set('from')} /></label>
        <label className="inline">Đến<input type="datetime-local" value={filter.to} onChange={set('to')} /></label>
        <select aria-label="Người thực hiện hoặc duyệt" value={filter.staffId} onChange={set('staffId')}>
          <option value="">Mọi người</option>
          {accounts?.map((a) => <option key={a.id} value={a.id}>{a.fullName}</option>)}
        </select>
        <select aria-label="Loại thao tác" value={filter.action} onChange={set('action')}>
          <option value="">Mọi thao tác</option>
          {actions?.map((a) => <option key={a} value={a}>{actionName(a)}</option>)}
        </select>
        <input placeholder="Mã đối tượng, ví dụ session:12" aria-label="Đối tượng" value={filter.target} onChange={set('target')} />
      </div>
      {result && !result.items.length && <p>Không có thao tác phù hợp.</p>}
      {!!result?.items.length && (
        <table className="audit">
          <thead><tr><th>Lúc</th><th>Thao tác</th><th>Người thực hiện</th><th>Người duyệt</th><th>Đối tượng</th></tr></thead>
          <tbody>
            {result.items.map((r) => (
              <Fragment key={r.id}>
                <tr className="clickable" onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <td>{new Date(r.at).toLocaleString('vi-VN')}</td>
                  <td><button className="audit-action" aria-expanded={open === r.id}>{actionName(r.action)}</button></td>
                  <td><span className="mobile-label">Thực hiện </span>{name(r.actorId) || '—'}</td>
                  <td>{r.approverId && <><span className="mobile-label">Người duyệt </span>{name(r.approverId)}</>}</td>
                  <td>{targetName(r.target)}</td>
                </tr>
                {open === r.id && (
                  <tr>
                    <td colSpan={5}>
                      <pre>{JSON.stringify({ đối_tượng: r.target, trước: r.before, sau: r.after, lý_do: r.reason, thiết_bị: r.device }, null, 2)}</pre>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      <div className="row">
        <button className="secondary" disabled={filter.page <= 1} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>Trang trước</button>
        <span>Trang {filter.page}/{pages}</span>
        <button className="secondary" disabled={filter.page >= pages} onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>Trang sau</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
