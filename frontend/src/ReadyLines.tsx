// UC-B04: dòng món sẵn sàng, chờ mang ra (GET /ready-lines).
export interface ReadyLine {
  id: number
  sessionId: number
  tables: { code: string }[]
  menuItemName: string
  saleUnitName: string
  qtyReadyToServe: number
  version: number
}
