import { useState } from 'react'

/** Nút − / + chọn số lượng, thay cho gõ số trên điện thoại (NFR09: vùng chạm ≥ 44px). Nhiều hơn 10 (ví dụ chai trong két) thì gõ thẳng số được. */
export function Stepper({ label, value, min, max, disabled, typed = max > 10, onChange }: {
  label: string
  value: number
  min: number
  max: number
  disabled?: boolean
  typed?: boolean
  onChange: (value: number) => void
}) {
  const [blank, setBlank] = useState(false) // xóa hết để gõ số khác: ô phải trống, nếu không gõ 2 thành 12
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="secondary" aria-label="Bớt 1" disabled={disabled || value <= min} onClick={() => { setBlank(false); onChange(value - 1) }}>−</button>
      {typed ? (
        <input
          type="number"
          inputMode="numeric"
          required // ô đang trống thì không gửi được, kể cả sau khi rời ô
          aria-label={label}
          value={blank ? '' : value}
          disabled={disabled}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setBlank(e.target.value === '')
            // Ô trống chưa phải là số: giữ số cũ trên nút, đừng báo 0 hay 1 lên màn.
            if (e.target.value !== '') onChange(Math.min(max, Math.max(min, Math.trunc(Number(e.target.value)) || 0)))
          }}
        />
      ) : <output>{value}</output>}
      <button type="button" className="secondary" aria-label="Thêm 1" disabled={disabled || value >= max} onClick={() => { setBlank(false); onChange(value + 1) }}>+</button>
    </div>
  )
}
