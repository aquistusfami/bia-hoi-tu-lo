export interface TableFilterValue { area: string; code: string }
export const allTables: TableFilterValue = { area: '', code: '' }

export function matchesTable(filter: TableFilterValue, area: string, code: string) {
  return (!filter.area || filter.area === area) && code.toUpperCase().includes(filter.code.trim().toUpperCase())
}
