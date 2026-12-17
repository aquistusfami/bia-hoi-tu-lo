import type { TableFilterValue } from './table-filter'

// Chỉ lọc phần hiển thị. Giữ nguyên các bàn đã chọn khi ghép hoặc đặt ở nhiều khu vực.
export function TableFilter({ areas, value, onChange }: {
  areas: string[]
  value: TableFilterValue
  onChange: (next: TableFilterValue) => void
}) {
  return (
    <div className="table-filter">
      <select aria-label="Khu vực" value={value.area} onChange={(e) => onChange({ ...value, area: e.target.value })}>
        <option value="">Tất cả khu vực</option>
        {areas.map((name) => <option key={name}>{name}</option>)}
      </select>
      <input type="search" aria-label="Tìm mã bàn" placeholder="Tìm mã bàn" value={value.code}
        onChange={(e) => onChange({ ...value, code: e.target.value })} />
    </div>
  )
}
