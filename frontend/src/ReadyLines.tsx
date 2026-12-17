// UC-B04: hiển thị cùng dữ liệu với nút chọn bàn, không tải danh sách thứ hai.
export interface ReadyLine {
  id: number
  sessionId: number
  tables: { code: string }[]
  menuItemName: string
  saleUnitName: string
  qtyReadyToServe: number
}

export function ReadyLines({ lines }: { lines: ReadyLine[] }) {
  return (
    <span className="ready-items">
      {lines.map((line) => (
        <span key={line.id}>{line.qtyReadyToServe} × {line.menuItemName} ({line.saleUnitName})</span>
      ))}
    </span>
  )
}
