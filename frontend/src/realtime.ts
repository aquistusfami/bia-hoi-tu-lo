import { useEffect, useState } from 'react'
import { api, getToken } from './api'

export type RealtimeStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
export type RealtimeHandler<T = unknown> = (data: T, at?: string) => void

interface RealtimeMessage {
  event?: string
  data?: unknown
  at?: string
}

const MAX_RECONNECT_MS = 5000 // NFR04: tự nối lại trong <= 10 giây

// Sinh mã chống trùng UUID cho BR-B06 (gửi order) và BR-E12 (thanh toán).
export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

// Kết nối WebSocket dùng chung (NFR04): tự lấy vé, tự nối lại khi rớt mạng và đồng bộ lại phòng đăng ký.
export class RealtimeClient {
  private ws: WebSocket | null = null
  private mode: { kind: 'staff' } | { kind: 'guest'; qrToken: string } | null = null
  private status: RealtimeStatus = 'disconnected'
  private attempt = 0
  private hasConnectedOnce = false
  private manualDisconnect = false
  private reconnectTimer: number | null = null
  private readonly subscribedRooms = new Map<string, number>() // phòng → số màn đang nghe
  private readonly eventListeners = new Map<string, Set<RealtimeHandler>>()
  private readonly statusListeners = new Set<(s: RealtimeStatus) => void>()

  getStatus(): RealtimeStatus {
    return this.status
  }

  connectStaff(): void {
    if (!getToken()) return
    if (this.mode?.kind === 'staff' && (this.status === 'connected' || this.status === 'connecting')) return
    this.mode = { kind: 'staff' }
    this.manualDisconnect = false
    this.hasConnectedOnce = false
    this.attempt = 0
    void this.openConnection()
  }

  connectGuest(qrToken: string): void {
    if (!qrToken) return
    if (this.mode?.kind === 'guest' && this.mode.qrToken === qrToken && this.ws) return
    this.mode = { kind: 'guest', qrToken }
    this.manualDisconnect = false
    this.hasConnectedOnce = false
    this.attempt = 0
    void this.openConnection()
  }

  disconnect(): void {
    this.manualDisconnect = true
    this.mode = null
    this.hasConnectedOnce = false
    this.attempt = 0
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect')
      this.ws = null
    }
    this.setStatus('disconnected')
  }

  subscribe(rooms: string[]): void {
    const added: string[] = []
    for (const room of rooms) {
      const users = this.subscribedRooms.get(room) ?? 0
      this.subscribedRooms.set(room, users + 1)
      if (users === 0) added.push(room)
    }
    if (added.length > 0 && this.mode?.kind === 'staff') {
      this.send({ type: 'subscribe', rooms: added })
    }
  }

  unsubscribe(rooms: string[]): void {
    const removed: string[] = []
    for (const room of rooms) {
      const users = this.subscribedRooms.get(room) ?? 0
      if (users > 1) this.subscribedRooms.set(room, users - 1)
      else if (this.subscribedRooms.delete(room)) removed.push(room)
    }
    if (removed.length > 0 && this.mode?.kind === 'staff') {
      this.send({ type: 'unsubscribe', rooms: removed })
    }
  }

  on<T = unknown>(event: string, handler: RealtimeHandler<T>): () => void {
    let set = this.eventListeners.get(event)
    if (!set) {
      set = new Set()
      this.eventListeners.set(event, set)
    }
    const stored = handler as RealtimeHandler
    set.add(stored)
    return () => {
      set.delete(stored)
      if (set.size === 0) this.eventListeners.delete(event)
    }
  }

  onStatus(handler: (s: RealtimeStatus) => void): () => void {
    this.statusListeners.add(handler)
    handler(this.status)
    return () => {
      this.statusListeners.delete(handler)
    }
  }

  private async openConnection(): Promise<void> {
    if (!this.mode || this.manualDisconnect) return
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }

    this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'connecting')

    let wsUrl: string
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    if (this.mode.kind === 'staff') {
      if (!getToken()) {
        this.disconnect()
        return
      }
      try {
        const { ticket } = await api<{ ticket: string }>('/realtime/ticket', { method: 'POST' })
        wsUrl = `${protocol}//${window.location.host}/api/ws?ticket=${encodeURIComponent(ticket)}`
      } catch {
        this.scheduleReconnect()
        return
      }
    } else {
      wsUrl = `${protocol}//${window.location.host}/api/ws?qrToken=${encodeURIComponent(this.mode.qrToken)}`
    }

    if (this.manualDisconnect || !this.mode) return
    if (this.ws) {
      this.ws.onclose = null
      this.ws.close()
    }

    const socket = new WebSocket(wsUrl)
    this.ws = socket

    socket.onopen = () => {
      this.hasConnectedOnce = true
      this.attempt = 0
      this.setStatus('connected')

      if (this.mode?.kind === 'staff' && this.subscribedRooms.size > 0) {
        this.send({ type: 'subscribe', rooms: [...this.subscribedRooms.keys()] })
      }
      // Kể cả lần nối đầu: phiếu gửi sau khi màn đã tải mà trước khi nối xong thì không có sự kiện nào báo.
      this.emitLocal('reconnected', undefined)
    }

    socket.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as RealtimeMessage
        if (typeof msg.event === 'string') {
          this.emitLocal(msg.event, msg.data, msg.at)
        }
      } catch {
        // Bỏ qua thông điệp không hợp lệ
      }
    }

    socket.onclose = () => {
      if (this.ws === socket) this.ws = null
      if (!this.manualDisconnect && this.mode) {
        this.scheduleReconnect()
      } else {
        this.setStatus('disconnected')
      }
    }

    socket.onerror = () => {
      socket.close()
    }
  }

  private scheduleReconnect(): void {
    if (this.manualDisconnect || !this.mode || this.reconnectTimer !== null) return
    this.setStatus('reconnecting')
    const delay = Math.min(1000 * 2 ** this.attempt, MAX_RECONNECT_MS)
    this.attempt += 1
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null
      void this.openConnection()
    }, delay)
  }

  private send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload))
    }
  }

  private setStatus(next: RealtimeStatus): void {
    if (this.status === next) return
    this.status = next
    for (const listener of [...this.statusListeners]) listener(next)
  }

  private emitLocal(event: string, data: unknown, at?: string): void {
    const handlers = this.eventListeners.get(event)
    if (!handlers) return
    for (const fn of [...handlers]) fn(data, at)
  }
}

export const realtimeClient = new RealtimeClient()

export function useRealtimeStatus(): RealtimeStatus {
  const [status, setStatus] = useState<RealtimeStatus>(() => realtimeClient.getStatus())
  useEffect(() => realtimeClient.onStatus(setStatus), [])
  return status
}

export function useRealtimeEvent<T = unknown>(event: string, handler: RealtimeHandler<T>): void {
  useEffect(() => realtimeClient.on(event, handler), [event, handler])
}

export function useRealtimeRooms(rooms: string[]): void {
  const key = rooms.join('|')
  useEffect(() => {
    if (!key) return
    const list = key.split('|')
    realtimeClient.subscribe(list)
    return () => realtimeClient.unsubscribe(list)
  }, [key])
}
