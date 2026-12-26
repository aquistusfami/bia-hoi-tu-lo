import { type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { QRCodeSVG } from 'qrcode.react'
import { api, ApiError } from './api'
import { CashierCancel, type Supervisor, SupervisorFields } from './Cancel'
import { Keypad } from './Keypad'
import { PrintButton } from './PrintButton'
import { createIdempotencyKey, useRealtimeEvent } from './realtime'
import { ReturnEntryPanel } from './Returns'
import { SplitEditor } from './SplitBill'
import { mergeInvoices, type SessionInvoices, splittable } from './split-bill'

// UC-E01 Kiểm đồ, tạm tính (NV13), UC-E02 Thanh toán (NV14). API: backend/src/payment/payment.controller.ts.
interface Session { id: number; lineVersion: number; status: 'SERVING' | 'AWAITING_PAYMENT'; guestCount: number; openedAt: string; tables: string[]; itemsCheckedBy: string | null }
interface Unserved { orderLineId: number; item: string; qty: number; status: string }
interface Line { orderLineId: number; name: string | null; quantity: number; unitPrice: number; amount: number }
interface TaxLine { taxGroupId: number; rate: number; taxAmount: number; netAmount: number }
interface Bill { lines: Line[]; subtotal: number; discountAmount: number; amountDue: number; paid: number; remaining: number; taxLines: TaxLine[] | null }
interface PreBill extends Bill { at: string; lineVersion: number; sessionStatus: 'SERVING' | 'AWAITING_PAYMENT' }
interface Payment {
  id: number
  method: 'CASH' | 'BANK_TRANSFER' | 'CARD'
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED'
  amount: number
  excessAmount: number
  excessStatus: 'AWAITING_REFUND' | 'REFUNDED' | null
  tenderedAmount: number | null
  changeAmount: number | null
  requestKey: string
}
interface Invoice extends Bill {
  id: number
  code: string
  status: 'OPEN' | 'PARTIALLY_PAID' | 'PAID' | 'WRITTEN_OFF'
  splitMode: 'NONE' | 'BY_ITEM' | 'EQUAL' | 'BY_AMOUNT' // UC-E03
  splitPool?: Line[]
  splitLocked?: boolean
  version: number
  issuedAt: string | null
  discountReason: string | null // UC-E04
  payments: Payment[]
}
interface PaymentResult { invoice: Invoice; change: number }
// GET /discount-limit (P05): mức thu ngân được tự áp, vượt thì cần quản ca duyệt PIN (UC-E04 A1).
interface DiscountLimit { maxPercent: number; maxAmount: number }
interface Seller { name: string; address: string; taxCode: string }
// GET /payments/:id/transfer-qr (BR-E11): tài khoản theo P20, demo = tài khoản thử.
interface TransferQr { amount: number; content: string; bankBin: string; accountNo: string; accountName: string; demo: boolean; payload: string }

const wholeMoney = /^\s*(\d+|\d{1,3}(\.\d{3})+)\s*đ?\s*$/ // "150000.00" không phải 15.000.000
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`
const dateTime = (s: string) => new Date(s).toLocaleString('vi-VN')
const methodName = { CASH: 'Tiền mặt', BANK_TRANSFER: 'Chuyển khoản', CARD: 'Thẻ' }
const paymentStatus = { PENDING: 'chờ xác nhận', SUCCEEDED: 'đã nhận', FAILED: 'thất bại' }
const invoiceStatus = { OPEN: 'Chưa trả', PARTIALLY_PAID: 'Trả một phần', PAID: 'Đã thanh toán', WRITTEN_OFF: 'Thất thu' }
const splitLabel: Record<Invoice['splitMode'], string> = { NONE: '', BY_ITEM: ' (tách theo món)', EQUAL: ' (chia đều)', BY_AMOUNT: ' (theo số tiền)' }
const lineStatus: Record<string, string> = { SENT: 'chờ làm', IN_PROGRESS: 'đang làm', READY: 'sẵn sàng, chưa mang ra' }
// Mệnh giá khách hay đưa: làm tròn số phải thu lên 50, 100, 200, 500 nghìn, lấy hai mức gần nhất.
const roundUps = (due: number) => [...new Set([50_000, 100_000, 200_000, 500_000].map((k) => Math.ceil(due / k) * k))].filter((n) => n > due).sort((a, b) => a - b).slice(0, 2)
const tableNames = (s: Session) => `Bàn ${s.tables.join(', ')}`

// canCollect: thu ngân, quản ca. Phục vụ chỉ yêu cầu thanh toán và xem tạm tính (BR-G01, kiểm lại ở backend).
// isSupervisor: quản ca tự duyệt giảm giá vượt P05, không cần PIN (UC-E04 A1).
// initialSessionId: mở từ sơ đồ bàn khi thu ngân/quản ca chạm bàn đang có khách.
export function PaymentPage({ canCollect, isSupervisor, initialSessionId }: { canCollect: boolean; isSupervisor: boolean; initialSessionId?: number }) {
  const [sessions, setSessions] = useState<Session[] | null>(null)
  const [selected, setSelected] = useState<Session | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [writeOff, setWriteOff] = useState<WriteOffResult | null>(null)
  const pending = useRef(initialSessionId)
  const loadVersion = useRef(0)

  const load = useCallback(() => {
    const version = ++loadVersion.current
    api<Session[]>('/checkout/sessions')
      .then((r) => {
        if (version !== loadVersion.current) return
        setSessions(r)
        setError('')
        const s = r.find((x) => x.id === pending.current)
        pending.current = undefined
        // Bàn đang mở: máy khác gộp hoặc chuyển bàn thì tờ in phải theo số khách và bàn mới.
        setSelected((cur) => {
          const now = r.find((x) => x.id === cur?.id)
          return s ?? (cur && now ? { ...cur, guestCount: now.guestCount, tables: now.tables } : cur)
        })
      })
      .catch((e: Error) => {
        if (version === loadVersion.current) setError(e.message)
      })
  }, [])

  // Bàn mới mở không có sự kiện riêng cho thu ngân nên danh sách tự tải lại mỗi 15 giây.
  useEffect(() => {
    if (selected) return
    load()
    const timer = setInterval(load, 15_000)
    return () => clearInterval(timer)
  }, [load, selected])
  // BR-E05: dựng lại bước kiểm đồ để phản hồi của lần tạm tính cũ không thể khôi phục phiếu đã hết hiệu lực.
  const invalidate = useCallback(() => {
    setRevision((n) => n + 1)
    setSelected((s) => s && { ...s, status: 'SERVING' })
  }, [])
  useRealtimeEvent<{ sessionId: number }>('session.order_added', useCallback(({ sessionId }) => {
    if (sessionId === selected?.id) invalidate()
    if (!selected || sessionId === selected.id) load()
  }, [selected, invalidate, load]))
  useRealtimeEvent('session.awaiting_payment', load)
  useRealtimeEvent('session.items_checked', load)
  useRealtimeEvent('reconnected', load)

  // BR-E14, BR-E16: đóng phiên hoặc ghi thất thu thì bỏ bàn khỏi cả hai danh sách ngay.
  function onClosed(id: number, result?: WriteOffResult) {
    setWriteOff(result ?? null)
    loadVersion.current++
    setSessions((rows) => rows?.filter((s) => s.id !== id) ?? null)
    setSelected(null)
  }

  const time = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  // Chờ thanh toán lên đầu, rồi theo giờ vào.
  const list = [...(sessions ?? [])].sort((a, b) => (a.status === b.status ? a.openedAt.localeCompare(b.openedAt) : a.status === 'AWAITING_PAYMENT' ? -1 : 1))
  const waiting = list.filter((s) => s.status === 'AWAITING_PAYMENT').length
  const overview = (
    <section className="pay">
      <h2>Thanh toán</h2>
      {writeOff && (
        <p role="status">Đã đóng phiên thất thu {vnd(writeOff.writtenOffAmount)} ({writeOff.invoices.map((i) => i.code).join(', ')}). Bàn sang Chờ dọn.</p>
      )}
      {sessions && list.length === 0 && <p className="muted">Không có bàn đang phục vụ.</p>}
      {list.length > 0 && (
        <>
          <p className="muted">{waiting > 0 ? `${waiting} bàn chờ thanh toán` : 'Chưa có bàn nào yêu cầu thanh toán.'}</p>
          <table className="session-table">
            <thead>
              <tr><th>Bàn</th><th>Trạng thái</th><th className="num">Khách</th><th className="num">Vào lúc</th></tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} className={s.status === 'AWAITING_PAYMENT' ? 'due-row' : ''}>
                  <td><button className={s.status === 'AWAITING_PAYMENT' ? '' : 'secondary'} onClick={() => { setRevision(0); setWriteOff(null); setSelected(s) }}>{tableNames(s)}</button></td>
                  <td>{s.status === 'AWAITING_PAYMENT' ? <strong>Chờ thanh toán</strong> : 'Đang phục vụ'}{s.itemsCheckedBy && <div className="muted">Đã kiểm đồ: {s.itemsCheckedBy}</div>}</td>
                  <td className="num">{s.guestCount}</td>
                  <td className="num">{time(s.openedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )

  return (
    <>
      {selected
        ? <Checkout key={`${selected.id}-${revision}`} invalidated={revision > 0} onStale={invalidate} session={selected} canCollect={canCollect} isSupervisor={isSupervisor} onBack={() => setSelected(null)} onClosed={(result) => onClosed(selected.id, result)} />
        : overview}
      {error && <p className="error" role="alert">{error}</p>}
      {canCollect && !isSupervisor && <CashierCancel sessions={sessions ?? []} onRefresh={load} />}
    </>
  )
}

function Checkout({ session, invalidated, onStale, canCollect, isSupervisor, onBack, onClosed }: { invalidated: boolean; onStale: () => void; session: Session; canCollect: boolean; isSupervisor: boolean; onBack: () => void; onClosed: (result?: WriteOffResult) => void }) {
  const [requested, setRequested] = useState(session.status === 'AWAITING_PAYMENT')
  const [unserved, setUnserved] = useState<Unserved[]>([])
  // BR-E02: kiểm đồ (UC-E01 bước 4–7) xong mới lập tạm tính; ReturnEntryPanel báo qua onChecked.
  const [checked, setChecked] = useState(false)
  const [checkedElsewhere, setCheckedElsewhere] = useState(false) // máy khác kiểm xong khi máy này đang nhập dở đồ trả
  const entering = useRef(false)
  const noteEntering = useCallback((on: boolean) => { entering.current = on }, [])
  // BR-E05: chưa xác minh được phiếu tạm tính; 'login' khi máy chủ báo hết phiên đăng nhập (401).
  const [verifyWarning, setVerifyWarning] = useState<'unverified' | 'login' | null>(null)
  const [bill, setBill] = useState<PreBill | null>(null)
  const [moneyChanged, setMoneyChanged] = useState(false)
  const [invoices, setInvoices] = useState<Invoice[] | null>(null)
  const [settledTotal, setSettledTotal] = useState(0)
  function showInvoices(result: SessionInvoices<Invoice>) {
    setSelectedId(undefined)
    setSettledTotal(result.settledTotal ?? 0)
    setInvoices(result.invoices)
  }
  const [selectedId, setSelectedId] = useState<number>()
  const [splitting, setSplitting] = useState(false) // UC-E03
  const [limit, setLimit] = useState<DiscountLimit | null>(null) // P05
  const [seller, setSeller] = useState<Seller | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(session.status === 'AWAITING_PAYMENT')
  const [printNo, setPrintNo] = useState(1) // BR-E05: số lần in tạm tính của phiên

  // Kiểm lại phiên bản khi mất sự kiện, kể cả hủy món hoặc miễn tiền từ máy khác.
  useEffect(() => {
    if (!bill || invoices || busy) return
    const controller = new AbortController()
    const scheduleWarning = () => window.setTimeout(() => setVerifyWarning((w) => w ?? 'unverified'), 30_000)
    let warningTimer = scheduleWarning()
    const verify = async () => {
      let latest: PreBill
      try {
        latest = await api<PreBill>(`/sessions/${session.id}/prebill`, { method: 'POST', signal: controller.signal })
      } catch (err) {
        // Có món mới, đồ trả chờ xác nhận hoặc phiên đã trả đủ: phiếu cũ hết hiệu lực.
        if (!controller.signal.aborted && err instanceof ApiError && (err.status === 409 || err.status === 404)) return onStale()
        // BR-E05: chưa xác minh được thì giữ phiếu, thử lại khi có mạng hoặc ở lần kiểm tra kế tiếp.
        // Lỗi mạng thường tự hết nên chỉ cảnh báo sau 30 giây; máy chủ đã trả lỗi (401, 403, 5xx) thì cảnh báo ngay.
        if (!controller.signal.aborted && err instanceof ApiError) setVerifyWarning(err.status === 401 ? 'login' : 'unverified')
        return
      }
      if (controller.signal.aborted) return
      if (latest.sessionStatus !== 'AWAITING_PAYMENT' || latest.lineVersion !== bill.lineVersion) return onStale()
      window.clearTimeout(warningTimer)
      setVerifyWarning(null)
      // Máy khác vừa thu một phần hoặc giảm giá: món không đổi, chỉ số tiền đổi.
      if (latest.amountDue !== bill.amountDue || latest.paid !== bill.paid) {
        setBill(latest)
        setMoneyChanged(true)
        return
      }
      warningTimer = scheduleWarning()
    }
    const timer = window.setInterval(verify, 10000)
    window.addEventListener('online', verify)
    return () => {
      controller.abort()
      window.clearTimeout(warningTimer)
      window.clearInterval(timer)
      window.removeEventListener('online', verify)
    }
  }, [bill, invoices, busy, session.id, onStale])

  async function closeSession(nothingDue = false) {
    setBusy(true)
    setError('')
    try {
      // BR-E14: đã trả đủ rồi gọi thêm mà phần thêm hủy, miễn hết thì bước lập hóa đơn đưa phiên về Đã thanh toán.
      // Hóa đơn đã chia rồi miễn hết thì bước này báo cần tách lại; bỏ qua, bước đóng phiên tự kiểm và xóa hóa đơn thừa (BR-E16).
      if (nothingDue)
        await api(`/sessions/${session.id}/invoice`, { method: 'POST' }).catch((e) => {
          if (!(e instanceof ApiError && e.code === 'SPLIT_TOTAL_DECREASED')) throw e
        })
      await api(`/sessions/${session.id}/close`, { method: 'POST', body: JSON.stringify({ guestsLeft: true }) })
      onClosed()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { api<Seller>('/checkout/seller').then(setSeller).catch(() => {}) }, [])
  // UC-E04 A1: biết mức giảm thu ngân tự áp để hiện ô duyệt PIN khi vượt P05.
  useEffect(() => {
    if (canCollect) api<DiscountLimit>('/discount-limit').then(setLimit).catch(() => {})
  }, [canCollect])

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  // UC-E01 bước 8–9. Còn đồ trả chờ quầy bia (A5) hoặc máy khác vừa thêm món nên phải kiểm lại (BR-E02) thì quay lại bước kiểm đồ.
  const prebill = useCallback(async () => {
    try {
      setBill(await api<PreBill>(`/sessions/${session.id}/prebill`, { method: 'POST' }))
      setVerifyWarning(null)
      setMoneyChanged(false)
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'RETURN_PENDING' || err.code === 'ITEMS_NOT_CHECKED')) {
        setChecked(false)
        setBill(null)
      }
      throw err
    }
  }, [session.id])

  // UC-E01 bước 1–3: sang Chờ thanh toán; hết món chưa phục vụ và đã kiểm đồ thì tính tạm tính.
  const requestPayment = useCallback(() =>
    api<{ unserved: Unserved[]; itemsChecked: boolean }>(`/sessions/${session.id}/request-payment`, { method: 'POST' })
      .then((r) => {
        setRequested(true)
        setUnserved(r.unserved)
        return r
      }), [session.id])

  function request() {
    return run(async () => {
      const { unserved, itemsChecked } = await requestPayment()
      if (itemsChecked) setChecked(true) // BR-E02: phục vụ đã kiểm đồ ở máy khác
      if (unserved.length || !(checked || itemsChecked)) setBill(null)
      else await prebill()
    })
  }

  // BR-E01: mở lại bàn đang chờ thì kiểm tra món trước khi hiện bước kiểm đồ.
  useEffect(() => {
    if (session.status !== 'AWAITING_PAYMENT') return
    void requestPayment()
      .then(({ unserved, itemsChecked }) => {
        if (unserved.length || !itemsChecked) return
        setChecked(true)
        return run(prebill)
      })
      .catch((err: Error) => { setRequested(false); setError(err.message) })
      .finally(() => setBusy(false))
  }, [session.status, requestPayment, run, prebill])

  const onChecked = useCallback(() => {
    setCheckedElsewhere(false)
    setChecked(true)
    void run(prebill)
  }, [run, prebill])

  // BR-E02: thu ngân đang mở bàn thì phục vụ vừa kiểm đồ xong ở máy khác.
  useRealtimeEvent<{ sessionId: number }>('session.items_checked', useCallback(({ sessionId }) => {
    if (sessionId !== session.id || !requested || checked) return
    setUnserved([]) // máy chủ chỉ ghi khi không còn món chưa phục vụ
    if (entering.current) return setCheckedElsewhere(true) // giữ số đồ trả đang nhập, kẻo khách bị tính cả đồ đã trả
    onChecked()
  }, [session.id, requested, checked, onChecked]))

  // Khách mang thêm đồ ra trả sau khi đã có tạm tính: kiểm đồ lại, tạm tính cũ bỏ.
  const recheck = () => {
    setChecked(false)
    setBill(null)
  }

  // BR-E05: máy chủ đếm lần in và ghi nhật ký rồi mới in; món đã đổi thì phiếu này bỏ.
  async function countPrint() {
    setBusy(true)
    setError('')
    try {
      const r = await api<{ printNo: number }>(`/sessions/${session.id}/prebill/prints`, { method: 'POST', body: JSON.stringify({ lineVersion: bill!.lineVersion, amountDue: bill!.amountDue, paid: bill!.paid }) })
      setPrintNo(r.printNo)
      return true
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined
      if (code === 'PREBILL_STALE') onStale()
      else {
        setError((err as Error).message)
        // Lấy số tiền mới để thu ngân xem lại rồi mới in.
        if (code === 'PREBILL_AMOUNT_CHANGED' || code === 'RETURN_PENDING') await prebill().catch(() => {})
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  // UC-E02 bước 1–2.
  const openInvoices = () => run(async () => {
    try {
      showInvoices(await api<SessionInvoices<Invoice>>(`/sessions/${session.id}/invoice`, { method: 'POST' }))
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SPLIT_TOTAL_DECREASED') {
        showInvoices(err.details as SessionInvoices<Invoice>)
      }
      throw err
    }
  })
  function replace(inv: Invoice) {
    setSelectedId((current) => current ?? inv.id)
    setInvoices((list) => list?.map((i) => (i.id === inv.id ? { ...i, ...inv } : i)) ?? null)
  }
  // BR-E12: máy khác vừa đổi hóa đơn (có thể đã tách) thì tải lại mọi hóa đơn của bàn, không chỉ hóa đơn đang mở.
  async function reload(id: number) {
    const inv = await api<Invoice>(`/invoices/${id}`).catch(() => null)
    const all = await api<SessionInvoices<Invoice>>(`/sessions/${session.id}/invoice`, { method: 'POST' }).catch(() => null)
    if (!all) return inv ? replace(inv) : undefined // mất mạng, hoặc phiên đã trả đủ nên không mở lại hóa đơn
    // Máy chủ không trả lại hóa đơn đã trả đủ; giữ hóa đơn đang hiện để thu ngân xem khoản vừa ghi.
    const paid = (invoices ?? []).map((i) => (i.id === id && inv ? { ...i, ...inv } : i))
      .filter((i) => i.status === 'PAID' && !all.invoices.some((x) => x.id === i.id))
    setSelectedId((current) => current ?? id)
    setSettledTotal((all.settledTotal ?? 0) - paid.reduce((sum, i) => sum + i.paid, 0))
    setInvoices([...paid, ...all.invoices])
  }
  // UC-E03: chỉ hóa đơn Mở chưa có giao dịch thành công hay chờ xác nhận mới tách, gộp được (A3).
  const canSplit = invoices ? splittable(invoices) : []
  const merge = () => run(async () => showInvoices(await mergeInvoices(session.id, canSplit)))
  // BR-E16: số còn phải trả nếu khách bỏ về; backend tính lại và từ chối khi khác (WRITE_OFF_AMOUNT_CHANGED).
  const owed = invoices
    ? invoices.filter((i) => i.status === 'OPEN' || i.status === 'PARTIALLY_PAID').reduce((s, i) => s + i.remaining, 0)
    : bill?.remaining ?? 0

  const active = invoices?.find((i) => i.id === selectedId) ?? invoices?.find((i) => i.remaining > 0) ?? invoices?.[0]
  const step = invoices ? 2 : bill ? 1 : 0
  const pending = invoices?.flatMap((i) => i.payments).reduce((sum, p) => sum + (p.status === 'PENDING' ? p.amount : 0), 0) ?? 0

  return (
    <section className="pay">
      <div className="row">
        <button className="secondary" onClick={onBack}>Danh sách bàn</button>
        <h2>{tableNames(session)}</h2>
      </div>
      <ol className="steps" aria-label="Các bước thanh toán">
        {['Kiểm đồ', 'Tạm tính', 'Thu tiền'].map((name, i) => (
          <li key={name} className={i < step ? 'past' : ''} aria-current={i === step ? 'step' : undefined}>{name}</li>
        ))}
      </ol>
      {error && <p className="error" role="alert">{error}</p>}

      {!requested && (
        <>
          {invalidated && <p role="alert" className="error">Cần kiểm tra lại món. Phiếu tạm tính trước đó không còn dùng được.</p>}
          <p>Khách muốn trả tiền thì chọn yêu cầu thanh toán. Khách gọi thêm thì bàn tự về Đang phục vụ.</p>
          <button disabled={busy} onClick={() => request()}>Yêu cầu thanh toán</button>
        </>
      )}

      {unserved.length > 0 && (
        <div>
          <p role="status">Bàn đang chờ thanh toán. Cần phục vụ hoặc hủy các món sau trước khi lập tạm tính.</p>
          <ul>{unserved.map((l) => <li key={l.orderLineId}>{l.qty} × {l.item}: {lineStatus[l.status] ?? l.status}</li>)}</ul>
          <button disabled={busy} onClick={() => request()}>Kiểm tra lại</button>
        </div>
      )}

      {requested && !busy && unserved.length === 0 && !checked && !invoices && (
        <>
          {checkedElsewhere && (
            <div className="notice" role="status">
              <p>Máy khác vừa xác nhận đã kiểm đồ. Khách có trả đồ thì gửi quầy xác nhận trước khi sang tạm tính.</p>
              <button type="button" className="secondary" onClick={onChecked}>Sang tạm tính</button>
            </div>
          )}
          <ReturnEntryPanel sessionId={session.id} tables={session.tables} needsApproval={canCollect && !isSupervisor} onChecked={onChecked} onEntering={noteEntering} />
          <details className="disclosure exceptions">
            <summary>Việc khác</summary>
            <div className="row"><WriteOffForm sessionId={session.id} onDone={onClosed} /></div>
          </details>
        </>
      )}

      {bill && !invoices && (
        <>
          {verifyWarning === 'login' && (
            <p className="error" role="alert">Phiên đăng nhập đã hết hạn nên chưa xác minh được phiếu tạm tính. Hãy đăng nhập lại rồi tính lại trước khi báo khách.</p>
          )}
          {verifyWarning === 'unverified' && (
            <p className="error" role="alert">Chưa xác minh được phiếu tạm tính. Số tiền có thể đã thay đổi. Hãy tính lại trước khi báo khách.</p>
          )}
          {moneyChanged && <p role="status">Máy khác vừa thu tiền hoặc đổi giảm giá. Số tiền dưới đây đã cập nhật.</p>}
          <p>Tạm tính lúc {dateTime(bill.at)}, {bill.paid > 0 ? `đã thu ${vnd(bill.paid)}, còn ${vnd(bill.remaining)}` : 'chưa thu tiền'}.</p>
          <BillTable bill={bill} />
          <div className="row">
            {canCollect && (bill.lines.length > 0 || bill.remaining > 0) && <button disabled={busy} onClick={openInvoices}>Thanh toán {vnd(bill.remaining)}</button>}
            {/* BR-E16: không còn gì phải thu thì đóng phiên, không cần giao dịch. */}
            {canCollect && bill.lines.length === 0 && bill.remaining === 0 && <button disabled={busy} onClick={() => void closeSession(true)}>Khách đã rời, đóng phiên</button>}
            <button className="secondary" disabled={busy} onClick={() => request()}>Tính lại</button>
            <button className="secondary" disabled={busy} onClick={recheck}>Kiểm đồ lại</button>
            <PrintButton label="In tạm tính" disabled={busy} before={countPrint}>
              <Receipt printNo={printNo} title="PHIẾU TẠM TÍNH" seller={seller} session={session} bill={bill} at={bill.at} />
            </PrintButton>
          </div>
        </>
      )}

      {splitting && (
        <SplitEditor
          sessionId={session.id}
          invoices={canSplit}
          onDone={(result) => { showInvoices(result); setSplitting(false) }}
          onCancel={() => { setSplitting(false); void openInvoices() }}
        />
      )}

      {!splitting && invoices && active && (
        <div className="checkout-grid">
          <aside className="checkout-summary" aria-label="Thanh toán cả bàn">
            <dl aria-live="polite">
              <div><dt>Tổng cả bàn</dt><dd>{vnd(invoices.reduce((sum, i) => sum + i.amountDue, settledTotal))}</dd></div>
              <div><dt>Đã thu</dt><dd>{vnd(invoices.reduce((sum, i) => sum + i.paid, settledTotal))}</dd></div>
              <div><dt>Còn lại</dt><dd>{vnd(owed)}</dd></div>
            </dl>
            {pending > 0 && <strong className="pending-total">Chờ xác nhận {vnd(pending)}</strong>}
            {invoices.length > 1 && (
              <div className="invoice-list" role="group" aria-label="Chọn hóa đơn">
                {invoices.map((i) => (
                  <button key={i.id} className="secondary" aria-pressed={active.id === i.id}
                    onClick={() => setSelectedId(i.id)}>
                    {i.code}
                    <span>{i.payments.some((p) => p.status === 'PENDING') ? 'Chờ xác nhận' : invoiceStatus[i.status]} · {i.status === 'PAID' ? vnd(i.paid) : `Còn ${vnd(i.remaining)}`}</span>
                  </button>
                ))}
              </div>
            )}
            {invoices.every((i) => i.status === 'PAID') && (
              <div className="row">
                <p role="status">Đã thanh toán đủ. Bàn vẫn có khách cho tới khi xác nhận khách đã rời.</p>
                {/* UC-F04: thu ngân cũng được đóng phiên (BR-E14) */}
                {canCollect && <button disabled={busy} onClick={() => void closeSession()}>Khách đã rời, đóng phiên</button>}
              </div>
            )}
          </aside>
          <div className="invoice-detail">
            {invoices.map((inv) => (
              <div key={inv.id} hidden={inv.id !== active.id}>
                <InvoicePanel
                  invoice={inv}
                  session={session}
                  seller={seller}
                  isSupervisor={isSupervisor}
                  limit={limit}
                  onChange={replace}
                  onReopen={openInvoices}
                  onReload={() => reload(inv.id)}
                />
              </div>
            ))}
          </div>
        </div>
      )}
      {invoices?.length === 0 && <p>Bàn không còn món nào cần thu tiền.</p>}

      {!splitting && (owed > 0 || (canCollect && canSplit.length > 0)) && (
        <details className="disclosure exceptions">
          <summary>Việc khác</summary>
          <div className="row">
            {canCollect && canSplit.length > 0 && <button className="secondary" disabled={busy} onClick={() => setSplitting(true)}>Tách hóa đơn</button>}
            {canCollect && canSplit.length > 1 && <button className="secondary" disabled={busy} onClick={merge}>Gộp lại một hóa đơn</button>}
            {owed > 0 && <WriteOffForm sessionId={session.id} amount={owed} onDone={onClosed} />}
          </div>
        </details>
      )}
    </section>
  )
}

interface WriteOffResult { writtenOffAmount: number; invoices: { code: string; writtenOff: number }[] }

/**
 * UC-F04 A3, UC-E02 A9 (BR-E16): khách bỏ về không trả. Nhân viên báo, quản ca nhập PIN duyệt ngay trên máy này
 * (UC-G04); hóa đơn chưa trả sang Thất thu, phiên đóng, bàn sang Chờ dọn. Không ghi nợ khách.
 * Không truyền amount khi khách bỏ về trước lúc kiểm đồ, chưa có tạm tính: hỏi máy chủ số còn phải trả.
 */
function WriteOffForm({ sessionId, amount, onDone }: { sessionId: number; amount?: number; onDone: (result: WriteOffResult) => void }) {
  const [open, setOpen] = useState(false)
  const [supervisors, setSupervisors] = useState<Supervisor[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [quoted, setQuoted] = useState<number>()
  const due = quoted ?? amount
  const known = amount !== undefined
  const quote = useCallback(() => api<{ amount: number }>(`/sessions/${sessionId}/write-off`).then((r) => setQuoted(r.amount)).catch((e: Error) => setError(e.message)), [sessionId])
  useEffect(() => { if (open && !known) void quote() }, [open, known, quote])

  useEffect(() => {
    if (open) api<Supervisor[]>('/accounts/supervisors').then(setSupervisors).catch((e: Error) => setError(`Không tải được danh sách quản ca: ${e.message}`))
  }, [open])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    const pin = form.elements.namedItem('pin')
    if (pin instanceof HTMLInputElement) pin.value = '' // PIN dùng một lần, không giữ trên màn hình
    setBusy(true)
    setError('')
    try {
      onDone(await api<WriteOffResult>(`/sessions/${sessionId}/write-off`, {
        method: 'POST',
        body: JSON.stringify({ supervisorId: Number(f.get('supervisorId')), pin: f.get('pin'), reason: f.get('reason'), expectedAmount: due }),
      }))
    } catch (err) {
      setError((err as Error).message)
      // Số vừa đổi: hiện số máy chủ vừa tính để quản ca xem rồi duyệt lại.
      if (err instanceof ApiError && err.code === 'WRITE_OFF_AMOUNT_CHANGED') setQuoted((err.details as { amount: number }).amount)
    } finally {
      setBusy(false)
    }
  }

  if (!open) return <button className="secondary" onClick={() => setOpen(true)}>Khách bỏ về không trả…</button>
  return (
    <form className="card" onSubmit={submit}>
      <h3>Khách bỏ về: đóng phiên thất thu</h3>
      <p>Số còn phải trả <strong>{due === undefined ? '…' : vnd(due)}</strong> ghi thành khoản thất thu, hóa đơn chưa trả sang Thất thu. Cần quản ca duyệt bằng PIN.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <textarea name="reason" required maxLength={500} aria-label="Lý do, sự cố" placeholder="Mô tả sự cố, ví dụ: khách rời quán lúc 21:30, không liên lạc được" />
      <SupervisorFields supervisors={supervisors} />
      <div className="row">
        <button type="submit" disabled={busy || due === undefined}>Quản ca duyệt thất thu</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => { setOpen(false); setError('') }}>Thôi</button>
      </div>
    </form>
  )
}

// UC-E02 bước 3–9, A1, A3, A4, A6, A7 cho một hóa đơn; UC-E04 giảm giá.
function InvoicePanel({ invoice, session, seller, isSupervisor, limit, onChange, onReopen, onReload }: {
  invoice: Invoice
  session: Session
  seller: Seller | null
  isSupervisor: boolean
  limit: DiscountLimit | null
  onChange: (i: Invoice) => void
  onReopen: () => Promise<void>
  onReload: () => Promise<void>
}) {
  const [method, setMethod] = useState<'CASH' | 'BANK_TRANSFER'>('CASH')
  const [amount, setAmount] = useState('')
  const [change, setChange] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // BR-E12: mã chống trùng gắn với nội dung khoản thu; đổi phương thức hoặc số tiền là một lần ghi khác.
  const request = useRef<{ key: string; content: string } | null>(null)
  // BR-E12: đã gửi mà chưa rõ kết quả, nay hóa đơn đổi thì số và mã cũ hết giá trị: xem khoản đã thu rồi nhập lại.
  // Chưa gửi (đang nhập thì giảm giá hoặc xác nhận chuyển khoản) thì giữ số tiền khách đưa.
  const shownVersion = useRef(invoice.version)
  useEffect(() => {
    if (shownVersion.current === invoice.version) return
    shownVersion.current = invoice.version
    if (!request.current) return
    // Khoản vừa gửi đã được ghi thì vẫn phải báo tiền thừa cho thu ngân trả khách (BR-E09).
    const { key } = request.current
    const recorded = invoice.payments.find((p) => p.requestKey === key)
    if (recorded) setChange(recorded.changeAmount)
    request.current = null
    setAmount('')
    setError('Hóa đơn vừa thay đổi, có thể khoản vừa gửi đã được ghi. Xem các khoản đã thu rồi nhập lại số tiền.')
  }, [invoice.version, invoice.payments])
  // UC-E04: giảm giá hóa đơn Mở (BR-E13).
  const [discounting, setDiscounting] = useState(false)
  const [dmode, setDmode] = useState<'PERCENT' | 'AMOUNT'>('PERCENT')
  const [dvalue, setDvalue] = useState('')
  const [dreason, setDreason] = useState('')
  const [supervisors, setSupervisors] = useState<Supervisor[] | null>(null)

  const pending = invoice.payments.filter((p) => p.status === 'PENDING')
  // Khoản chuyển đang chờ chưa tính vào số đã thu (A4); trừ ra để không thu hai lần cùng một khoản.
  const toCollect = Math.max(0, invoice.remaining - pending.reduce((s, p) => s + p.amount, 0))
  const value = amount === '' ? 0 : Number(amount)
  const short = value > 0 && value < toCollect
  const tooMuch = method === 'BANK_TRANSFER' && value > toCollect

  // UC-E04 A3–A5, BR-E08, BR-E11
  const canDiscount = (invoice.status === 'OPEN' || invoice.status === 'PARTIALLY_PAID') && !pending.length
  const maxDiscount = invoice.subtotal - invoice.paid
  const dnum = Number(dvalue)
  const discountValue = Number.isFinite(dnum) && dnum > 0
    ? dmode === 'PERCENT' ? Math.floor((invoice.subtotal * dnum) / 100) : Math.floor(dnum)
    : 0
  // P05: vừa ≤ maxPercent% vừa ≤ maxAmount thì thu ngân tự áp; vượt thì cần quản ca (A1).
  const overLimit = limit !== null && discountValue > 0 &&
    (discountValue * 100 > invoice.subtotal * limit.maxPercent || discountValue > limit.maxAmount)

  const needsApproval = overLimit && !isSupervisor
  useEffect(() => {
    if (!discounting || isSupervisor) return
    const controller = new AbortController()
    api<Supervisor[]>('/accounts/supervisors?onDuty=true', { signal: controller.signal })
      .then(setSupervisors)
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(`Không tải được danh sách quản ca: ${e.message}`)
      })
    return () => controller.abort()
  }, [discounting, isSupervisor])

  async function send(path: string, body?: object) {
    setBusy(true)
    setError('')
    try {
      const r = await api<PaymentResult>(path, { method: 'POST', body: body && JSON.stringify(body) })
      if (path.endsWith('/payments')) request.current = null
      onChange(r.invoice)
      return r
    } catch (err) {
      const e = err as Error
      // BR-E12: mất mạng hoặc máy chủ lỗi thì chưa biết đã ghi hay chưa, lần bấm sau gửi lại cùng mã chống trùng.
      const answered = e instanceof ApiError && e.status < 500
      if (answered && path.endsWith('/payments') && e.code !== 'INVOICE_CHANGED') request.current = null
      setError(answered ? e.message : 'Chưa nhận được phản hồi của máy chủ. Bấm lại để gửi lại, hệ thống không ghi trùng.')
      // A6, A7: người khác vừa cập nhật hóa đơn, món vừa đổi hoặc mất phản hồi thì tải lại số mới.
      if (answered && (e.code === 'LINES_CHANGED' || e.code === 'SPLIT_TOTAL_DECREASED')) await onReopen()
      else if (!answered || e.status === 409) await onReload()
      return null
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const payment = method === 'CASH' ? { method, tendered: value } : { method, amount: value }
    const content = JSON.stringify(payment)
    if (request.current?.content !== content) request.current = { key: createIdempotencyKey(), content }
    setChange(null) // tiền thừa của lần thu trước
    const r = await send(`/invoices/${invoice.id}/payments`, { ...payment, invoiceVersion: invoice.version, requestKey: request.current.key })
    if (r) {
      setChange(method === 'CASH' ? r.change : null)
      setAmount('')
    }
  }

  // UC-E04: giảm giá / bỏ giảm giá trả về hóa đơn đã cập nhật; 409 thì tải lại như khi thu tiền.
  async function changeInvoice(path: string, body: object) {
    setBusy(true)
    setError('')
    try {
      onChange(await api<Invoice>(path, { method: 'POST', body: JSON.stringify(body) }))
      return true
    } catch (err) {
      const e = err as Error
      setError(e.message)
      if (e instanceof ApiError && e.status === 409) {
        if (e.code === 'LINES_CHANGED' || e.code === 'SPLIT_TOTAL_DECREASED') await onReopen()
        else await onReload()
      }
      return false
    } finally {
      setBusy(false)
    }
  }

  async function submitDiscount(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    const pin = form.elements.namedItem('pin')
    if (pin instanceof HTMLInputElement) pin.value = '' // PIN dùng một lần
    const ok = await changeInvoice(`/invoices/${invoice.id}/discount`, {
      invoiceVersion: invoice.version,
      mode: dmode,
      value: dnum,
      reason: dreason,
      ...(needsApproval ? { supervisorId: Number(f.get('supervisorId')), pin: f.get('pin') } : {}),
    })
    if (ok) {
      setDiscounting(false)
      setDmode('PERCENT')
      setDvalue('')
      setDreason('')
    }
  }

  return (
    <div className="invoice">
      <h3>Hóa đơn {invoice.code}: {invoiceStatus[invoice.status]}{splitLabel[invoice.splitMode]}</h3>
      <BillTable bill={invoice} />
      {invoice.discountAmount > 0 && invoice.discountReason && <p className="muted">Lý do giảm giá: {invoice.discountReason}</p>}
      {canDiscount && !discounting && (
        <div className="row">
          {invoice.discountAmount > 0
            ? <button type="button" className="secondary" disabled={busy} onClick={() => void changeInvoice(`/invoices/${invoice.id}/discount/remove`, { invoiceVersion: invoice.version })}>Bỏ giảm giá</button>
            : <button type="button" className="secondary" disabled={busy} onClick={() => { setSupervisors(null); setDiscounting(true) }}>Giảm giá…</button>}
        </div>
      )}
      {canDiscount && discounting && (
        <form className="card-inner" onSubmit={submitDiscount}>
          <h4>Giảm giá hóa đơn</h4>
          <div className="row" role="group" aria-label="Kiểu giảm giá">
            {(['PERCENT', 'AMOUNT'] as const).map((m) => (
              <button type="button" key={m} aria-pressed={dmode === m} className={dmode === m ? '' : 'secondary'} disabled={busy} onClick={() => setDmode(m)}>
                {m === 'PERCENT' ? 'Theo %' : 'Theo số tiền'}
              </button>
            ))}
          </div>
          <label>
            {dmode === 'PERCENT' ? 'Mức giảm (%)' : 'Số tiền giảm (đồng)'}
            <input
              required type="number" inputMode="decimal" min={dmode === 'PERCENT' ? 0.01 : 1} step={dmode === 'PERCENT' ? 0.01 : 1}
              value={dvalue} onChange={(e) => setDvalue(e.target.value)}
            />
          </label>
          {discountValue > 0 && <p className="muted">Giảm {vnd(discountValue)}, khách trả {vnd(Math.max(0, maxDiscount - discountValue))}.</p>}
          {discountValue > maxDiscount && <p className="error">Số giảm vượt số còn phải trả {vnd(maxDiscount)}.</p>}
          <textarea required maxLength={500} aria-label="Lý do giảm giá" placeholder="Lý do giảm giá, ví dụ: khách quen, bù món ra chậm" value={dreason} onChange={(e) => setDreason(e.target.value)} />
          {needsApproval && (
            <>
              <p className="muted">Thu ngân được giảm tối đa {limit?.maxPercent}% và không quá {vnd(limit?.maxAmount ?? 0)}. Mức giảm này cần quản ca duyệt bằng PIN.</p>
              {supervisors === null ? null : supervisors.length
                ? <SupervisorFields supervisors={supervisors} />
                : <p role="status">Chưa có quản ca nào nhận ca để duyệt giảm giá.</p>}
            </>
          )}
          <div className="row">
            <button disabled={busy || discountValue <= 0 || discountValue > maxDiscount || (needsApproval && !supervisors?.length)}>{busy ? 'Đang ghi…' : 'Lưu giảm giá'}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => { setDiscounting(false); setError('') }}>Thôi</button>
          </div>
        </form>
      )}
      {invoice.payments.length > 0 && (
        <ul>
          {invoice.payments.map((p) => (
            <li key={p.id}>
              {methodName[p.method]} {vnd(p.amount)}: {paymentStatus[p.status]}
              {p.excessAmount > 0 && `, dư ${vnd(p.excessAmount)} ${p.excessStatus === 'REFUNDED' ? 'đã hoàn ngoài hệ thống' : 'chờ hoàn (đã báo quản ca)'}`}
            </li>
          ))}
        </ul>
      )}
      {change !== null && <p className="change back" role="status">Tiền thừa trả khách <b>{vnd(change)}</b></p>}
      {error && <p className="error" role="alert">{error}</p>}

      {pending.map((p) => (
        <PendingTransfer
          key={p.id}
          payment={p}
          code={invoice.code}
          busy={busy}
          onConfirm={(receivedAmount) => send(`/payments/${p.id}/confirm`, { receivedAmount })}
          onFail={() => send(`/payments/${p.id}/fail`)}
        />
      ))}

      {(invoice.status === 'OPEN' || invoice.status === 'PARTIALLY_PAID') && toCollect > 0 && (
        <form className="card-inner" onSubmit={submit}>
          <div className="row" role="group" aria-label="Phương thức">
            {(['CASH', 'BANK_TRANSFER'] as const).map((m) => (
              <button type="button" key={m} aria-pressed={method === m} className={method === m ? '' : 'secondary'} disabled={busy} onClick={() => { setMethod(m); setAmount(m === 'CASH' ? '' : String(toCollect)) }}>
                {methodName[m]}
              </button>
            ))}
          </div>
          <label>
            {method === 'CASH' ? 'Khách đưa (đồng)' : 'Số tiền cần chuyển (đồng)'}
            <input className="money" required inputMode="numeric" autoComplete="off" disabled={busy}
              onPaste={(e) => { if (!wholeMoney.test(e.clipboardData.getData('text'))) e.preventDefault() }}
              onDrop={(e) => { if (!wholeMoney.test(e.dataTransfer.getData('text'))) e.preventDefault() }}
              value={value ? value.toLocaleString('vi-VN') : ''} onChange={(e) => {
                // Chỉ nhận chữ số và dấu chấm hàng nghìn: bỏ bừa ký tự lạ thì dán "150000,00" thành 15.000.000.
                const digits = e.target.value.replace(/[.\sđ]/g, '')
                if (!/^\d{0,9}$/.test(digits)) return
                // Thêm dấu chấm làm con trỏ nhảy về cuối; phần bên phải con trỏ không đổi nên đặt lại theo nó.
                const input = e.target
                const right = input.value.length - (input.selectionStart ?? input.value.length)
                flushSync(() => setAmount(digits.replace(/^0+/, '')))
                const at = Math.max(0, input.value.length - right)
                input.setSelectionRange(at, at)
              }} />
          </label>
          {method === 'CASH' && (
            <>
              <div className="row">
                <button type="button" className="secondary" disabled={busy} onClick={() => setAmount(String(toCollect))}>Khách đưa đủ {vnd(toCollect)}</button>
                {roundUps(toCollect).map((n) => <button key={n} type="button" className="secondary" disabled={busy} onClick={() => setAmount(String(n))}>{vnd(n)}</button>)}
              </div>
              <Keypad label="Bàn phím nhập tiền" value={amount} maxLength={9} zeros disabled={busy} onChange={setAmount} />
            </>
          )}
          {method === 'CASH' && value > toCollect && pending.length > 0 && (
            // BR-E11: chuyển khoản chờ chưa tính vào đã thu, nên máy chủ thối theo còn phải trả chưa trừ khoản chờ.
            <p className="error">
              Đang chờ chuyển khoản {vnd(invoice.remaining - toCollect)}: máy chủ không thối tiền phần này. Thối tay {vnd(value - toCollect)} rồi nhập {vnd(toCollect)}, nếu không phần chuyển về sau sẽ thành tiền dư chờ hoàn.
            </p>
          )}
          {method === 'CASH' && value >= toCollect && <p className="change back" role="status">Tiền thừa trả khách <b>{vnd(Math.max(0, value - invoice.remaining))}</b></p>}
          {short && <p className="change" role="status">Còn thiếu <b>{vnd(toCollect - value)}</b> <span>Tiếp tục thì ghi là trả một phần.</span></p>}
          {tooMuch && <p className="error">Số chuyển vượt số còn phải thu {vnd(toCollect)}.</p>}
          <button className="main" disabled={busy || value <= 0 || tooMuch}>
            {busy ? 'Đang ghi…' : method === 'BANK_TRANSFER' ? 'Tạo yêu cầu chuyển khoản' : short ? `Thu một phần ${vnd(value)}` : 'Xác nhận thu tiền'}
          </button>
        </form>
      )}

      {invoice.status === 'PAID' && (
        <PrintButton label="In hóa đơn">
          <Receipt title="HÓA ĐƠN THANH TOÁN" seller={seller} session={session} bill={invoice} at={invoice.issuedAt} code={invoice.code} payments={invoice.payments} />
        </PrintButton>
      )}
    </div>
  )
}

// A1 (BR-E11): chỉ xác nhận khi thấy tiền về tài khoản quán, không dựa vào ảnh chụp của khách.
function PendingTransfer({ payment, code, busy, onConfirm, onFail }: {
  payment: Payment
  code: string
  busy: boolean
  onConfirm: (received: number) => void
  onFail: () => void
}) {
  const [received, setReceived] = useState(String(payment.amount))
  const [qr, setQr] = useState<TransferQr | null>(null)
  const [qrError, setQrError] = useState('')
  useEffect(() => {
    let stale = false
    api<TransferQr>(`/payments/${payment.id}/transfer-qr`)
      .then((r) => { if (!stale) setQr(r) })
      .catch((err) => { if (!stale) setQrError((err as Error).message) })
    return () => { stale = true }
  }, [payment.id, payment.amount])
  return (
    <form className="card-inner transfer" onSubmit={(e) => { e.preventDefault(); onConfirm(Number(received)) }}>
      <p>Khách chuyển <strong>{vnd(payment.amount)}</strong>, nội dung <strong>{code}</strong></p>
      {qr && (
        <div className="transfer-qr">
          {qr.demo && <p className="qr-demo" role="note">DEMO: tài khoản thử, không chuyển tiền thật</p>}
          <QRCodeSVG value={qr.payload} size={220} marginSize={2} title={`Mã QR chuyển khoản ${vnd(qr.amount)}, nội dung ${qr.content}`} />
          <p>{qr.accountName}<br />Số tài khoản {qr.accountNo} · BIN {qr.bankBin}</p>
        </div>
      )}
      {qrError && <p className="error" role="alert">Không hiện được mã QR: {qrError}. Đọc số tài khoản cho khách.</p>}
      <p>Chỉ xác nhận khi tiền đã về tài khoản quán, không dựa vào ảnh chụp của khách.</p>
      <label>
        Số tiền thực nhận (đồng)
        <input required type="number" min={1} step={1} inputMode="numeric" value={received} onChange={(e) => setReceived(e.target.value)} />
      </label>
      {Number(received) > payment.amount && <p className="error">Khách chuyển dư: phần dư ghi Chờ hoàn và báo quản ca.</p>}
      <div className="row">
        <button disabled={busy}>Đã nhận tiền</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => { if (confirm('Đánh dấu chuyển khoản này thất bại để khách trả cách khác?')) onFail() }}>Khách đổi cách trả</button>
      </div>
    </form>
  )
}

/** Bia gọi nhiều lượt in thành một dòng như hóa đơn quán; từng lượt đã có trên phiếu kiểm đồ (BR-E02). */
function mergeLines(lines: Line[]) {
  const merged = new Map<string, Line>()
  for (const l of lines) {
    const key = `${l.name}|${l.unitPrice}`
    const m = merged.get(key)
    merged.set(key, m ? { ...m, quantity: m.quantity + l.quantity, amount: m.amount + l.amount } : l)
  }
  return [...merged.values()]
}

function BillTable({ bill }: { bill: Bill }) {
  return (
    <>
      {bill.lines.length > 0 && (
        <table>
          <thead><tr><th>Món</th><th className="num">SL</th><th className="num">Đơn giá</th><th className="num">Thành tiền</th></tr></thead>
          <tbody>
            {mergeLines(bill.lines).map((l) => (
              <tr key={l.orderLineId}><td>{l.name}</td><td className="num">{l.quantity}</td><td className="num">{vnd(l.unitPrice)}</td><td className="num">{vnd(l.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <dl className="totals">
        {bill.discountAmount > 0 && <><dt>Tổng tiền hàng</dt><dd>{vnd(bill.subtotal)}</dd><dt>Giảm giá</dt><dd>-{vnd(bill.discountAmount)}</dd></>}
        <dt>Phải trả (đã gồm thuế)</dt><dd>{vnd(bill.amountDue)}</dd>
        {bill.taxLines?.map((t) => (
          <div key={t.taxGroupId}><dt>Thuế GTGT {t.rate}% trên {vnd(t.netAmount)}</dt><dd>{vnd(t.taxAmount)}</dd></div>
        ))}
        {bill.paid > 0 && <><dt>Đã thu</dt><dd>{vnd(bill.paid)}</dd></>}
        <dt className="due">Còn phải trả</dt><dd className="due">{vnd(bill.remaining)}</dd>
      </dl>
    </>
  )
}

// Tờ in 80 mm: tạm tính (chưa có code) và hóa đơn sau khi thu đủ. Mỗi món hai dòng để tên dài không bị ép cột.
function Receipt({ title, seller, session, bill, at, code, printNo = 1, payments = [] }: {
  title: string
  seller: Seller | null
  session: Session
  bill: Bill
  at: string | null
  code?: string
  printNo?: number
  payments?: Payment[]
}) {
  const time = (s: string) => new Date(s).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
  const row = (left: ReactNode, right: ReactNode, className = '') => <div className={`rr ${className}`}><span>{left}</span><span>{right}</span></div>
  return (
    <>
      {seller && <header><b>{seller.name}</b><br />{seller.address}<br />MST: {seller.taxCode}</header>}
      <h1>{title}</h1>
      {!code && <p className="tag">CHƯA THANH TOÁN{printNo > 1 && ` · In lần ${printNo}`}</p>}
      <section>
        {code && row('Số', <b>{code}</b>)}
        {row('Bàn', <b>{session.tables.join(', ')}</b>, 'wrap')}
        {row('Số khách', session.guestCount)}
        {row('Giờ vào', time(session.openedAt))}
        {at && row(code ? 'Thanh toán' : 'Lập lúc', time(at))}
      </section>
      {/* BR-E07: hóa đơn chia đều hoặc theo số tiền không có dòng món riêng. */}
      {code && bill.lines.length === 0 && <section>{row('Tách từ hóa đơn chung của bàn', '')}</section>}
      {bill.lines.length > 0 && (
        <section>
          {mergeLines(bill.lines).map((l) => (
            <div className="item" key={l.orderLineId}>
              <b>{l.name}</b>
              {row(`${l.quantity} × ${l.unitPrice.toLocaleString('vi-VN')}`, (l.quantity * l.unitPrice).toLocaleString('vi-VN'))}
              {/* BR-E04: chai trả lại từ két trừ theo giá hoàn, không đổi số lượng két. */}
              {l.amount !== l.quantity * l.unitPrice && row('Trừ chai trả lại', (l.amount - l.quantity * l.unitPrice).toLocaleString('vi-VN'))}
            </div>
          ))}
        </section>
      )}
      <section>
        {bill.discountAmount > 0 && <>{row('Cộng tiền món', vnd(bill.subtotal))}{row('Giảm giá', `-${vnd(bill.discountAmount)}`)}</>}
        {row(code ? 'PHẢI TRẢ' : 'TẠM TÍNH', vnd(bill.amountDue), 'total')}
        {!code && bill.paid > 0 && <>{row('Đã trả', vnd(bill.paid))}{row('CÒN PHẢI TRẢ', vnd(bill.remaining), 'total')}</>}
        <p>Giá đã gồm thuế GTGT.</p>
        {/* Thuế trên tạm tính chỉ để tham khảo (BR-H02) nên xem trên màn hình, không in. */}
        {code && bill.taxLines?.map((t) => <div key={t.taxGroupId}>{row(`Thuế ${t.rate}% trên ${vnd(t.netAmount)}`, vnd(t.taxAmount))}</div>)}
      </section>
      {code && (
        <section>
          {payments.filter((p) => p.status === 'SUCCEEDED').map((p) => (
            <div key={p.id}>
              {row(methodName[p.method], vnd(p.tenderedAmount ?? p.amount))}
              {!!p.changeAmount && row('Tiền thừa trả khách', vnd(p.changeAmount))}
              {p.excessAmount > 0 && row(`Tiền chuyển thừa, ${p.excessStatus === 'REFUNDED' ? 'đã hoàn' : 'chờ hoàn'}`, vnd(p.excessAmount))}
            </div>
          ))}
        </section>
      )}
      <footer>
        {code
          ? <><b>Cảm ơn quý khách, hẹn gặp lại!</b><br />Phiếu của quán, không thay hóa đơn điện tử.</>
          : <>Quý khách kiểm tra món trước khi trả tiền.<br />Gọi thêm món thì phiếu này hết hiệu lực.</>}
      </footer>
    </>
  )
}
