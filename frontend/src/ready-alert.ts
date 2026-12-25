import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { useRealtimeEvent, useRealtimeRooms } from './realtime'

/** Dòng của GET /ready-lines, chỉ lấy trường dùng để đếm. */
export interface ReadyQty { qtyReadyToServe: number; qtyOrdered: number; qtyCancelled: number; qtyServed: number }
/** Sự kiện line.ready (dispatch.service.ts). */
interface ReadyEvent { lineId: number; menuItemName: string; saleUnitName: string; tableCodes: string[] }

// qtyReadyToServe chưa trừ phần hủy sau khi làm xong (BR-C01), tính như màn Mang món.
export const readyQty = (l: ReadyQty) => Math.max(0, Math.min(l.qtyReadyToServe, l.qtyOrdered - l.qtyCancelled - l.qtyServed))

let audio: AudioContext | undefined
/** Tiếng "bíp" và rung ngắn; máy không hỗ trợ hoặc trình duyệt chặn thì bỏ qua, vẫn còn thông báo trên màn. */
function signal() {
  navigator.vibrate?.(200)
  try {
    audio ??= new AudioContext()
    void audio.resume()
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = 880
    volume.gain.value = 0.2
    tone.connect(volume).connect(audio.destination)
    tone.start()
    tone.stop(audio.currentTime + 0.2)
  } catch { /* không có loa */ }
}

/** BR-B09: bếp/quầy báo xong thì phục vụ biết ngay dù đang ở màn nào; số chờ mang hiện trên nút Mang món. */
export function useReadyAlert(on: boolean, areaIds: number[]) {
  const [waiting, setWaiting] = useState(0)
  const [fresh, setFresh] = useState<ReadyEvent[]>([])
  const latest = useRef(0) // phản hồi cũ về muộn không được xóa thông báo vừa hiện
  const load = useCallback(() => {
    if (!on) return
    const request = ++latest.current
    api<(ReadyQty & { id: number; tables: { code: string }[] })[]>('/ready-lines').then((lines) => {
      if (request !== latest.current) return
      setWaiting(lines.reduce((sum, l) => sum + readyQty(l), 0))
      const now = new Map(lines.filter((l) => readyQty(l) > 0).map((l) => [l.id, l.tables.map((t) => t.code)]))
      // Người khác đã mang thì thôi báo; khách chuyển bàn thì báo bàn mới (BR-D02).
      setFresh((list) => list.filter((l) => now.has(l.lineId)).map((l) => ({ ...l, tableCodes: now.get(l.lineId)! })))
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
    setFresh((list) => [...list.filter((l) => l.lineId !== e.lineId), e])
    signal()
    load()
  }, [on, load]))
  useRealtimeEvent('line.served', load)
  useRealtimeEvent('session.table_changed', load)
  useRealtimeEvent('cancel.updated', load)
  useRealtimeEvent('reconnected', load)
  return { waiting, fresh, dismiss: useCallback(() => setFresh([]), []) }
}
