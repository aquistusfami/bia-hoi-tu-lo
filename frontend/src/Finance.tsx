import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { api, getToken } from './api'
import { useRealtimeEvent } from './realtime'

type Group = { id: number; name: string }
type Totals = { invoiceCount: number; grossAmount: number; netAmount: number; taxAmount: number }
type Report = { from: string; to: string; total: Totals; rows: (Totals & { taxGroupId: number; rate: number })[] }
type Rate = { id: number; rate: number; validFrom: string; validTo: string | null }
type Schedule = { taxGroupId: number; currentRate: number | null; rates: Rate[] }
type Excess = { id: number; amount: number; excessAmount: number; resolvedAt: string | null; invoice: { code: string } }
const money = (n: number) => n.toLocaleString('vi-VN') + 'đ'
const date = (s: string) => s.split('-').reverse().join('/')
const day = (offset = 0) => new Date(Date.now() + (7 + 24 * offset) * 3600000).toISOString().slice(0, 10)
const reportPath = (from: string, to: string) => `/reports/revenue-by-tax?from=${from}&to=${to}`

export function Finance({ onDuty }: { onDuty: boolean }) {
  const [tab, setTab] = useState('Doanh thu')
  const [groups, setGroups] = useState<Group[]>([])
  const [error, setError] = useState('')
  const load = useCallback(() => api<Group[]>('/tax-groups').then((rows) => {
    setGroups(rows)
    setError('')
  }).catch((e: Error) => setError(e.message)), [])
  useEffect(() => { void load() }, [load])
  const name = (id: number) => groups.find((g) => g.id === id)?.name ?? `Nhóm ${id}`
  return (
    <section className="finance">
      <div className="row" role="group" aria-label="Tài chính">
        {['Doanh thu', 'Thuế suất', ...(onDuty ? ['Hoàn tiền dư'] : [])].map((t) => (
          <button key={t} aria-pressed={tab === t} className={tab === t ? '' : 'secondary'} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error} <button onClick={load}>Tải lại nhóm</button></p>}
      {tab === 'Doanh thu' && <Revenue name={name} />}
      {tab === 'Thuế suất' && <TaxRates name={name} reloadGroups={load} />}
      {tab === 'Hoàn tiền dư' && <Refunds />}
    </section>
  )
}

function Revenue({ name }: { name: (id: number) => string }) {
  const [from, setFrom] = useState(day())
  const [to, setTo] = useState(day())
  const [report, setReport] = useState<Report>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [query, setQuery] = useState({ from, to })
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    api<Report>(reportPath(query.from, query.to), { signal })
      .then((r) => { if (!signal.aborted) setReport(r) })
      .catch((e: Error) => { if (!signal.aborted) setError(e.message) })
      .finally(() => { if (!signal.aborted) setBusy(false) })
    return () => controller.abort()
  }, [query])

  async function download(r: Report) {
    setError('')
    setBusy(true)
    try {
      const res = await fetch('/api' + reportPath(r.from, r.to) + '&format=csv', {
        headers: { authorization: 'Bearer ' + getToken() },
      })
      if (!res.ok || !res.headers.get('content-type')?.includes('text/csv')) throw new Error('Không xuất được báo cáo. Vui lòng tải lại.')
      const link = document.createElement('a')
      link.href = URL.createObjectURL(await res.blob())
      link.download = `doanh-thu_${r.from}_${r.to}.csv`
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <>
      <h2>Doanh thu theo nhóm thuế</h2>
      <form className="row period" onSubmit={(e) => {
        e.preventDefault()
        setError('')
        setBusy(true)
        setReport(undefined)
        setQuery({ from, to })
      }}>
        <label>Từ ngày<input required type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>Đến ngày<input required type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button disabled={busy}>Xem báo cáo</button>
        {report && <button type="button" className="secondary" disabled={busy || from !== report.from || to !== report.to} onClick={() => download(report)}>Xuất CSV</button>}
      </form>
      {busy && <p role="status">Đang tải…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {report && (
        <>
          <p>Hóa đơn đã thanh toán từ {date(report.from)} đến {date(report.to)} theo giờ Việt Nam.</p>
          <dl className="revenue-total">
            <div><dt>Doanh thu gồm thuế</dt><dd>{money(report.total.grossAmount)}</dd></div>
            <div><dt>Chưa thuế</dt><dd>{money(report.total.netAmount)}</dd></div>
            <div><dt>Thuế GTGT</dt><dd>{money(report.total.taxAmount)}</dd></div>
            <div><dt>Số hóa đơn</dt><dd>{report.total.invoiceCount}</dd></div>
          </dl>
          {report.rows.length ? (
            <div className="report-table"><table>
              <thead><tr><th>Nhóm thuế</th><th>Thuế suất</th><th>Hóa đơn</th><th>Chưa thuế</th><th>Thuế GTGT</th><th>Gồm thuế</th></tr></thead>
              <tbody>{report.rows.map((r) => (
                <tr key={r.taxGroupId + '-' + r.rate}>
                  <th scope="row">{name(r.taxGroupId)}</th>
                  <td data-label="Thuế suất">{r.rate}%</td><td data-label="Hóa đơn">{r.invoiceCount}</td>
                  <td data-label="Chưa thuế">{money(r.netAmount)}</td><td data-label="Thuế GTGT">{money(r.taxAmount)}</td>
                  <td data-label="Gồm thuế">{money(r.grossAmount)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p>Không có hóa đơn đã thanh toán trong khoảng này.</p>}
          <p className="muted">Một hóa đơn có thể thuộc nhiều nhóm và chỉ được tính một lần trong tổng số hóa đơn. Tiền chuyển dư không tính vào doanh thu.</p>
        </>
      )}
    </>
  )
}

type Editor = { mode: 'group' } | { mode: 'add'; group: number } | { mode: 'edit' | 'delete'; group: number; row: Rate }

function TaxRates({ name, reloadGroups }: { name: (id: number) => string; reloadGroups: () => Promise<void> }) {
  const [rows, setRows] = useState<Schedule[]>()
  const [editor, setEditor] = useState<Editor>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const load = useCallback(() => api<Schedule[]>('/tax-rates').then((data) => {
    setRows(data)
    setError('')
  }).catch((e: Error) => setError(e.message)), [])
  useEffect(() => { void load() }, [load])
  const open = (next?: Editor) => { setEditor(next); setError(''); setNotice('') }

  async function save(e: FormEvent<HTMLFormElement>, selected: Editor) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const reason = form.get('reason')
    const rate = Number(form.get('rate'))
    const rule = { rate, validFrom: form.get('from'), validTo: form.get('to') || null }
    const path = selected.mode === 'group' ? '/groups' : selected.mode === 'add' ? '' : '/revise'
    const body = selected.mode === 'group'
      ? { name: form.get('name'), forAlcohol: form.has('alcohol'), rate, reason }
      : selected.mode === 'add'
        ? { taxGroupId: selected.group, ...rule, reason }
        : { taxGroupId: selected.group, id: selected.row.id, replacement: selected.mode === 'delete' ? null : rule, reason }
    setBusy(true)
    setError('')
    try {
      await api('/tax-rates' + path, { method: 'POST', body: JSON.stringify(body) })
      setEditor(undefined)
      setNotice(selected.mode === 'delete' ? 'Đã xóa mức chưa có hiệu lực.' : 'Đã lưu lịch thuế suất.')
      setRows(undefined)
      await Promise.all([load(), ...(selected.mode === 'group' ? [reloadGroups()] : [])])
    } catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }

  const titles = { group: 'Thêm nhóm thuế', add: 'Thêm thuế suất', edit: 'Sửa thuế suất', delete: 'Xóa thuế suất' }
  const row = editor && 'row' in editor ? editor.row : undefined
  if (editor) return (
    <form className="finance-form" onSubmit={(e) => save(e, editor)}>
      <h2>{titles[editor.mode]}{'group' in editor && ' · ' + name(editor.group)}</h2>
      {editor.mode === 'group' && (
        <>
          <label>Tên nhóm<input name="name" required maxLength={100} /></label>
          <label className="inline"><input name="alcohol" type="checkbox" />Nhóm bia, rượu</label>
          <p>Mức đầu tiên áp dụng từ hôm nay cho nhóm mới.</p>
        </>
      )}
      {editor.mode === 'delete' ? (
        <p>Xóa mức {editor.row.rate}% từ {date(editor.row.validFrom)}. Mức liền trước sẽ được kéo dài để thay thế.</p>
      ) : (
        <>
          <label>Thuế suất (%)<input type="number" name="rate" min="0" max="100" step="0.01" required defaultValue={row?.rate} /></label>
          {editor.mode !== 'group' && (
            <>
              <label>Hiệu lực từ<input type="date" name="from" min={day(1)} required defaultValue={row?.validFrom ?? day(1)} /></label>
              <label>Đến hết ngày (tùy chọn)<input type="date" name="to" min={day(1)} defaultValue={row?.validTo ?? ''} /></label>
              <p className="muted">Chỉ áp dụng từ ngày mai trở đi. Nếu để trống ngày kết thúc, mức mới sẽ không có thời hạn.</p>
            </>
          )}
        </>
      )}
      <label>Lý do<input name="reason" required maxLength={500} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="row">
        <button disabled={busy}>{editor.mode === 'delete' ? 'Xác nhận xóa' : 'Lưu'}</button>
        <button type="button" disabled={busy} className="secondary" onClick={() => open()}>Bỏ qua</button>
      </div>
    </form>
  )
  return (
    <>
      <div className="row">
        <h2>Thuế suất theo nhóm món</h2>
        <button onClick={() => open({ mode: 'group' })} disabled={busy}>Thêm nhóm thuế</button>
        <button className="secondary" disabled={busy} onClick={() => { void load(); void reloadGroups() }}>Tải lại</button>
      </div>
      {notice && <p role="status" className="notice">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="tax-groups">
        {rows?.map(({ taxGroupId: group, currentRate, rates }) => (
          <article key={group}>
            <h3>{name(group)}</h3>
            <strong>{currentRate === null ? 'Chưa có mức hiệu lực' : 'Hôm nay · ' + currentRate + '%'}</strong>
            {rates.map((r) => (
              <div className="rate-row" key={r.id}>
                <b>{r.rate}%</b>
                <span>{date(r.validFrom)} – {r.validTo ? date(r.validTo) : 'Không thời hạn'}</span>
                {r.validFrom > day() && <div className="row">
                  <button className="secondary" onClick={() => open({ mode: 'edit', group, row: r })}>Sửa</button>
                  <button className="secondary" onClick={() => open({ mode: 'delete', group, row: r })}>Xóa</button>
                </div>}
              </div>
            ))}
            <button className="secondary" onClick={() => open({ mode: 'add', group })}>Thêm thuế suất</button>
          </article>
        ))}
      </div>
    </>
  )
}

function Refunds() {
  const [items, setItems] = useState<Excess[]>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const revision = useRef(0)
  const load = useCallback(() => {
    const id = ++revision.current
    return api<Excess[]>('/payments/excess').then((rows) => {
      if (revision.current === id) { setItems(rows); setError('') }
    }).catch((e: Error) => { if (revision.current === id) setError(e.message) })
  }, [])
  useEffect(() => { void load() }, [load])
  useRealtimeEvent('TRANSFER_EXCESS', load)
  useRealtimeEvent('reconnected', load)

  async function confirm(e: FormEvent<HTMLFormElement>, item: Excess) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api(`/payments/${item.id}/refund-excess`, {
        method: 'POST', body: JSON.stringify({ refundRef: data.get('refundRef'), reason: data.get('reason') }),
      })
      ++revision.current
      setItems((list) => list?.filter((p) => p.id !== item.id))
      setNotice(`Đã ghi nhận hoàn ${money(item.excessAmount)} cho ${item.invoice.code} · Mã ${data.get('refundRef')}`)
    } catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <>
      <div className="row"><h2>Chuyển khoản dư chờ hoàn ({items?.length ?? '…'})</h2>
        <button className="secondary" disabled={busy} onClick={load}>Tải lại</button>
      </div>
      <p>Chỉ xác nhận sau khi đã chuyển trả khách bên ngoài hệ thống. Thao tác này không chuyển tiền.</p>
      {notice && <p role="status" className="notice">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {items?.length === 0 && <p>Không còn khoản dư chờ hoàn.</p>}
      {items?.map((item) => (
        <details key={item.id} className="disclosure">
          <summary>{item.invoice.code} · Giao dịch {item.id} · Dư {money(item.excessAmount)}</summary>
          <form className="finance-form" onSubmit={(e) => confirm(e, item)}>
            <p>Thực nhận {money(item.amount)} {item.resolvedAt && ' · ' + new Date(item.resolvedAt).toLocaleString('vi-VN')}</p>
            <label>Mã tham chiếu chuyển trả<input name="refundRef" required maxLength={128} /></label>
            <label>Lý do<input name="reason" required maxLength={500} /></label>
            <label className="inline"><input required type="checkbox" />Đã hoàn ngoài hệ thống {money(item.excessAmount)}</label>
            <button disabled={busy}>Ghi nhận đã hoàn</button>
          </form>
        </details>
      ))}
    </>
  )
}
