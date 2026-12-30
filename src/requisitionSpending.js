// Costos de requisiciones recibidas: total por requisición y gasto por rango de fechas.
// La fecha del gasto es la fecha de recepción (receipt.purchased_on).

const round = value => Math.round(value * 100) / 100

export function receiptTotal(row) {
  if (row?.status !== 'RECIBIDA' || !row.receipt?.items) return null
  return round(row.receipt.items.reduce((total, item) => total + Number(item.quantity || 0) * Number(item.unit_cost || 0), 0))
}

export function formatMoney(value, currency = 'USD') {
  return `${currency} ${Number(value).toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// Recibidas con fecha de recepción dentro de [from, to] (fechas YYYY-MM-DD; vacías = sin límite).
export function receivedInRange(rows, from, to) {
  return (rows || []).filter(row => {
    const day = row.status === 'RECIBIDA' ? row.receipt?.purchased_on : null
    return Boolean(day) && (!from || day >= from) && (!to || day <= to)
  })
}

// Totales por moneda y desglose mensual {month: 'YYYY-MM', currency, total, count}.
export function spendingSummary(rows) {
  const totals = {}, months = {}
  for (const row of rows) {
    const total = receiptTotal(row)
    if (total == null) continue
    const currency = row.receipt.currency || 'USD'
    const month = row.receipt.purchased_on.slice(0, 7)
    totals[currency] = round((totals[currency] || 0) + total)
    const key = `${month}|${currency}`
    months[key] = months[key] || { month, currency, total: 0, count: 0 }
    months[key].total = round(months[key].total + total)
    months[key].count += 1
  }
  return {
    totals: Object.entries(totals).map(([currency, total]) => ({ currency, total })),
    months: Object.values(months).sort((a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency)),
  }
}

// Requisición de energía y consumibles (combustible, etc.): todos sus ítems son de tipo CONSUMIBLE.
export function isConsumableRequisition(row) {
  const items = row?.requisition?.items || []
  return items.length > 0 && items.every(item => item.item_type === 'CONSUMIBLE')
}
