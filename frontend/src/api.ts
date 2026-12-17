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

const TOKEN = 'token'

export function getToken(): string | null {
  try { return sessionStorage.getItem(TOKEN) } catch { return null }
}

export function setToken(token: string | null) {
  try { token ? sessionStorage.setItem(TOKEN, token) : sessionStorage.removeItem(TOKEN) } catch { /* bỏ qua */ }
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

async function request<T>(path: string, init: RequestInit, token: string | null): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...init.headers },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message[0].replace(/^\w+: /, '') : body.message
    throw new ApiError(msg ?? `Lỗi ${res.status}`, res.status, body.code, body)
  }
  return body as T
}

export function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  return request(path, init, getToken())
}

export function publicApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  return request(path, init, null)
}
