import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'

/** Dòng của GET /ready-lines, chỉ lấy trường dùng để đếm. */
export interface ReadyQty { qtyReadyToServe: number; qtyOrdered: number; qtyCancelled: number; qtyServed: number }
/** Sự kiện line.ready (dispatch.service.ts). */
interface ReadyEvent { lineId: number; sessionId: number; menuItemName: string; saleUnitName: string; tableCodes: string[] }

// qtyReadyToServe chưa trừ phần hủy sau khi làm xong (BR-C01), tính như màn Mang món.
export const readyQty = (l: ReadyQty) => Math.max(0, Math.min(l.qtyReadyToServe, l.qtyOrdered - l.qtyCancelled - l.qtyServed))

let audio: AudioContext | undefined
let resuming = false
let rungAt = -Infinity
function context() {
  if (typeof AudioContext === 'undefined') return undefined
  try { return (audio ??= new AudioContext()) } catch { return undefined /* không có loa */ }
}

function beep(ctx: AudioContext) {
  const tone = ctx.createOscillator()
  const volume = ctx.createGain()
  tone.frequency.value = 880
  volume.gain.value = 0.2
  tone.connect(volume).connect(ctx.destination)
  tone.start()
  tone.stop(ctx.currentTime + 0.2)
}

/** Tiếng "bíp" và rung ngắn; máy không hỗ trợ hoặc trình duyệt chặn thì bỏ qua, vẫn còn thông báo trên màn. */
export function signal() {
  navigator.vibrate?.(200)
  const ctx = context()
  if (!ctx) return
  if (ctx.state === 'running') {
    // Chuyển màn đúng lúc có món mới thì hai màn cùng báo: chỉ kêu một tiếng.
    if (performance.now() - rungAt < 1000) return
    rungAt = performance.now()
    return beep(ctx)
  }
  const resumed = ctx.resume() // lần nào cũng gọi: chỉ lần do người chạm mới mở được khóa
  if (resuming) return void resumed.catch(() => {}) // chỉ giữ một tiếng, kẻo mở khóa thì kêu dồn
  resuming = true
  resumed.then(() => beep(ctx), () => {}).finally(() => { resuming = false })
}

/** Trình duyệt chặn tiếng tới khi có người chạm vào trang (TV bếp vừa tải lại). */
export function useSoundBlocked() {
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    const ctx = context()
    if (!ctx) return
    const update = () => setBlocked(ctx.state !== 'running')
    const timer = window.setTimeout(update, 500) // vừa tạo thì luôn là suspended, chờ trình duyệt mở
    ctx.addEventListener('statechange', update)
    return () => { window.clearTimeout(timer); ctx.removeEventListener('statechange', update) }
  }, [])
  return blocked
}

/** BR-B09: bếp/quầy báo xong thì phục vụ biết ngay dù đang ở màn nào; số chờ mang hiện trên nút Mang món. */
export function useReadyAlert(on: boolean, areaIds: number[]) {
  const [waiting, setWaiting] = useState(0)
  const [fresh, setFresh] = useState<ReadyEvent[]>([])
  const [undone, setUndone] = useState<(ReadyEvent & { qtyLeft: number })[]>([])
  const latest = useRef(0) // phản hồi cũ về muộn không được xóa thông báo vừa hiện
  const load = useCallback(() => {
    if (!on) return
    const request = ++latest.current
    api<(ReadyQty & { id: number; tables: { code: string }[] })[]>('/ready-lines').then((lines) => {
      if (request !== latest.current) return
      setWaiting(lines.reduce((sum, l) => sum + readyQty(l), 0))
      const now = new Map(lines.filter((l) => readyQty(l) > 0).map((l) => [l.id, { tableCodes: l.tables.map((t) => t.code), qtyLeft: readyQty(l) }]))
      // Người khác đã mang thì thôi báo; khách chuyển bàn thì báo bàn mới (BR-D02).
      setFresh((list) => list.filter((l) => now.has(l.lineId)).map((l) => ({ ...l, tableCodes: now.get(l.lineId)!.tableCodes })))
      setUndone((list) => list.map((l) => ({ ...l, qtyLeft: 0, ...now.get(l.lineId) })))
    }).catch(() => {})
  }, [on])
  useEffect(() => {
    load()
    const timer = window.setInterval(load, 15_000) // line.served chỉ phát vào phòng phiên
    return () => window.clearInterval(timer)
  }, [load])
  useRealtimeRooms(on ? areaIds.map((id) => `area:${id}`) : [])
  useRealtimeEvent<ReadyEvent>('line.ready', useCallback((e) => {
    if (!on) return
    setUndone([]) // tin mới nhất được hiện, tin cũ không che món vừa xong
    setFresh((list) => [...list.filter((l) => l.lineId !== e.lineId), e])
    signal()
    load()
  }, [on, load]))
  useRealtimeEvent<ReadyEvent & { qtyLeft: number }>('line.ready_undone', useCallback((e) => {
    if (!on) return
    setUndone((list) => [...list.filter((l) => l.lineId !== e.lineId), e])
    load()
  }, [on, load]))
  useRealtimeEvent('line.served', load)
  useRealtimeEvent<{ sessionId: number; toTableCodes: string[]; mergedSessionId?: number }>('session.table_changed', useCallback((e) => {
    // Món lùi hết không còn trong /ready-lines nên lấy bàn mới từ sự kiện (BR-D02).
    setUndone((list) => list.map((l) => (l.sessionId === e.sessionId || l.sessionId === e.mergedSessionId ? { ...l, sessionId: e.sessionId, tableCodes: e.toTableCodes } : l)))
    load()
  }, [load]))
  useRealtimeEvent('cancel.updated', load)
  useRealtimeEvent('reconnected', load)
  return {
    waiting,
    fresh,
    undone,
    dismiss: useCallback(() => setFresh([]), []),
    dismissUndone: useCallback(() => setUndone([]), []),
  }
}
