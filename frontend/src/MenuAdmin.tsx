import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { api } from './api'

export interface SaleUnit {
  id: number
  name: string
  price: number
  bottlesPerUnit?: number | null
  refundPerBottle?: number | null
  returnable?: boolean
}

export interface MenuItem {
  id: number
  name: string
  station: 'KITCHEN' | 'BAR'
  active: boolean
  soldOut: boolean
  quickServe: boolean
  taxGroupId: number
  saleUnits: SaleUnit[]
}

export function MenuAdmin() {
  const [menu, setMenu] = useState<MenuItem[]>([])
  const [taxGroups, setTaxGroups] = useState<{ id: number; name: string; forAlcohol: boolean }[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const emptyForm = { name: '', station: 'KITCHEN' as 'KITCHEN' | 'BAR', isAlcohol: false, taxGroupId: '', unitName: 'Đĩa', price: '', returnable: false }
  const [form, setForm] = useState(emptyForm)

  const load = useCallback(() => {
    Promise.all([api<MenuItem[]>('/menu?includeInactive=true'), api<{ id: number; name: string; forAlcohol: boolean }[]>('/tax-groups')])
      .then(([items, groups]) => { setMenu(items); setTaxGroups(groups) })
      .catch((err) => setError((err as Error).message))
  }, [])

  useEffect(() => { load() }, [load])

  async function toggle(item: MenuItem) {
    setBusy(true)
    setError('')
    try {
      await api(`/menu-items/${item.id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ soldOut: !item.soldOut }),
      })
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // P07: đơn vị nào khách trả lại được khi chưa mở, chưa bóc.
  async function toggleReturnable(item: MenuItem, unit: SaleUnit) {
    setBusy(true)
    setError('')
    try {
      await api(`/menu-items/${item.id}/sale-units`, { method: 'PUT', body: JSON.stringify({ saleUnits: [{ id: unit.id, name: unit.name, price: unit.price, returnable: !unit.returnable }] }) })
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('/menu-items', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          station: form.station,
          taxGroupId: Number(form.taxGroupId),
          isAlcohol: form.isAlcohol,
          quickServe: false,
          active: true,
          saleUnits: [{ name: form.unitName, price: Number(form.price), bottlesPerUnit: null, refundPerBottle: null, returnable: form.returnable }],
        }),
      })
      setForm(emptyForm)
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h2>Thực đơn và đơn vị bán</h2>
      <form onSubmit={create} className="row">
        <input required aria-label="Tên món" placeholder="Tên món" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select aria-label="Nơi chuẩn bị" value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value as 'KITCHEN' | 'BAR' })}>
          <option value="KITCHEN">Bếp</option>
          <option value="BAR">Quầy bia</option>
        </select>
        <label>
          <input type="checkbox" checked={form.isAlcohol} onChange={(e) => setForm({ ...form, isAlcohol: e.target.checked, taxGroupId: '' })} />
          Bia, rượu
        </label>
        <select required aria-label="Nhóm thuế" value={form.taxGroupId} onChange={(e) => setForm({ ...form, taxGroupId: e.target.value })}>
          <option value="">Nhóm thuế</option>
          {/* BR-H01: món bia, rượu chỉ chọn được nhóm thuế bia rượu */}
          {taxGroups.filter((g) => !form.isAlcohol || g.forAlcohol).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <input required aria-label="Đơn vị bán" placeholder="Đơn vị" value={form.unitName} onChange={(e) => setForm({ ...form, unitName: e.target.value })} />
        <input required type="number" min="0" aria-label="Giá" placeholder="Giá" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        <label className="inline">
          <input type="checkbox" checked={form.returnable} onChange={(e) => setForm({ ...form, returnable: e.target.checked })} />
          Trả được khi chưa mở
        </label>
        <button disabled={busy}>Thêm món</button>
      </form>
      <table>
        <tbody>
          {menu.map((item) => (
            <tr key={item.id}>
              <td>{item.name}<br /><small>{item.station === 'KITCHEN' ? 'Bếp' : 'Quầy bia'} · {item.saleUnits.map((u) => `${u.name} ${u.price.toLocaleString('vi-VN')}đ`).join(', ')}</small>
                <details className="disclosure menu-units">
                  <summary>Khách trả được: {item.saleUnits.filter((u) => u.returnable).map((u) => u.name).join(', ') || 'không'}</summary>
                  {item.saleUnits.map((u) => (
                    <label key={u.id} className="inline">
                      <input type="checkbox" checked={u.returnable ?? false} disabled={busy} onChange={() => void toggleReturnable(item, u)} />
                      {u.name} chưa mở, chưa bóc
                    </label>
                  ))}
                </details></td>
              <td className="actions">
                <button className="secondary" disabled={busy} onClick={() => void toggle(item)}>
                  {item.soldOut ? 'Mở bán' : 'Báo hết'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
