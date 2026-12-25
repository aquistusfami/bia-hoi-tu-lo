// Gọi API backend. Token đăng nhập giữ trong sessionStorage: đóng tab là phải đăng nhập lại.
export type Role = 'PHUC_VU' | 'BEP' | 'QUAY_BIA' | 'THU_NGAN' | 'QUAN_CA'
export const roleName: Record<Role, string> = {
  PHUC_VU: 'Phục vụ',
  BEP: 'Bếp',
  QUAY_BIA: 'Quầy bia',
  THU_NGAN: 'Thu ngân',
  QUAN_CA: 'Quản ca',
}
export interface User { id: number; username: string; fullName: string; role: Role }
// Kết quả đăng nhập (mật khẩu hoặc PIN); idleLockMinutes là P10 (UC-G01 A8).
export interface LoginResponse { accessToken: string; user: User; idleLockMinutes: number }

// UC-G01 A6: thiết bị dùng chung nhớ những người đã đăng nhập để đổi người nhanh bằng PIN.
// shortcut: danh sách theo từng thiết bị (localStorage), không lấy toàn bộ nhân viên từ máy chủ; đủ cho máy dùng chung của quán.
export interface RecentUser { username: string; fullName: string }
const RECENT = 'recentUsers'
export function recentUsers(): RecentUser[] {
  try { return JSON.parse(localStorage.getItem(RECENT) ?? '[]') as RecentUser[] } catch { return [] }
}
export function rememberUser(u: User) {
  const list = [{ username: u.username, fullName: u.fullName }, ...recentUsers().filter((r) => r.username !== u.username)].slice(0, 8)
  try { localStorage.setItem(RECENT, JSON.stringify(list)) } catch { /* bỏ qua */ }
}

const TOKEN = 'token'

export function getToken(): string | null {
  try { return sessionStorage.getItem(TOKEN) } catch { return null }
}

export function setToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(TOKEN, token)
    else sessionStorage.removeItem(TOKEN)
  } catch { /* bỏ qua */ }
}

// status, code (mã lỗi nghiệp vụ, ví dụ INVOICE_CHANGED) để màn hình biết cách xử lý tiếp.
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly details?: unknown
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

// Mạng treo thì lệnh đọc phải dừng, kẻo màn chờ mãi và khóa nút. Lệnh ghi không tự ngắt vì máy chủ có thể đã ghi rồi.
const READ_TIMEOUT_MS = 10_000

async function request<T>(path: string, init: RequestInit, token: string | null): Promise<T> {
  const timeout = init.method && init.method !== 'GET' ? undefined : AbortSignal.timeout(READ_TIMEOUT_MS)
  const orTimeout = (err: unknown) => {
    if (timeout?.aborted) throw new Error('Không kết nối được máy chủ') // không phải ApiError: máy chủ chưa trả lời
    throw err
  }
  const res = await fetch(`/api${path}`, {
    ...init,
    signal: timeout && init.signal ? AbortSignal.any([timeout, init.signal]) : timeout ?? init.signal,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers },
  }).catch(orTimeout)
  const body = await res.json().catch((err) => (timeout?.aborted ? orTimeout(err) : {}))
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message[0].replace(/^\w+: /, '') : body.message
    throw new ApiError(msg ?? (res.status >= 502 && res.status <= 504 ? 'Không kết nối được máy chủ' : `Lỗi ${res.status}`), res.status, body.code, body)
  }
  return body as T
}

export function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  return request(path, init, getToken())
}

export function publicApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  return request(path, init, null)
}
