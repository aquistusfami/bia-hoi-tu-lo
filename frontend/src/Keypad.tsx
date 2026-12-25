/** Bàn phím số to trên trang: nhập PIN và tiền khách đưa mà không cần bàn phím của máy (NFR09). */
export function Keypad({ label, value, maxLength, zeros, disabled, onChange }: {
  label: string
  value: string
  maxLength: number
  zeros?: boolean // thêm phím 000 khi nhập tiền
  disabled?: boolean
  onChange: (value: string) => void
}) {
  // Quá dài thì bỏ qua cả phím: cắt bớt sẽ biến 1.500.000 bấm nhầm 000 thành 150.000.000.
  const press = (key: string) => { if (value.length + key.length <= maxLength) onChange(value + key) }
  return (
    <div className="keypad" role="group" aria-label={label}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => <button key={k} type="button" className="secondary" disabled={disabled} onClick={() => press(k)}>{k}</button>)}
      {zeros
        ? <button type="button" className="secondary" disabled={disabled || !value} onClick={() => press('000')}>000</button>
        : <button type="button" className="secondary small" disabled={disabled || !value} onClick={() => onChange('')}>Xóa hết</button>}
      <button type="button" className="secondary" disabled={disabled || (zeros && !value)} onClick={() => press('0')}>0</button>
      <button type="button" className="secondary" aria-label="Xóa một số" disabled={disabled || !value} onClick={() => onChange(value.slice(0, -1))}>⌫</button>
    </div>
  )
}
