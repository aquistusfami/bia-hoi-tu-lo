/** Nút − / + chọn số lượng, thay cho gõ số trên điện thoại (NFR09: vùng chạm ≥ 44px). */
export function Stepper({ label, value, min, max, disabled, onChange }: {
  label: string
  value: number
  min: number
  max: number
  disabled?: boolean
  onChange: (value: number) => void
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="secondary" aria-label="Bớt 1" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>−</button>
      <output>{value}</output>
      <button type="button" className="secondary" aria-label="Thêm 1" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}
