import { type ReactNode, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// InvoicePrinter: in bằng trình duyệt, khổ 80 mm (CSS .receipt trong index.css). before trả false thì không in.
export function PrintButton({ label, disabled, before, children }: { label: string; disabled?: boolean; before?: () => Promise<boolean>; children: ReactNode }) {
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    if (!printing) return
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    window.print()
    return () => window.removeEventListener('afterprint', done)
  }, [printing])
  return (
    <>
      <button type="button" className="secondary" disabled={disabled || printing} onClick={async () => { if (!before || await before()) setPrinting(true) }}>{label}</button>
      {printing && createPortal(<div className="receipt">{children}</div>, document.body)}
    </>
  )
}
