// Comprueba si los repuestos previstos en la programación tienen existencias en bodega.

const amount = value => Number(value).toLocaleString('es-EC', { maximumFractionDigits: 2 })

// stock: { [spare_part_id]: existencia actual } o null si aún no se consultó.
export function stockShortages(parts, stock) {
  if (!stock) return []
  return (parts || [])
    .map(part => ({ ...part, available: Number(stock[part.spare_part_id] ?? 0), required: Number(part.quantity) }))
    .filter(part => part.required > 0 && part.available < part.required)
}

export function shortageMessage(shortages) {
  if (!shortages.length) return ''
  const detail = shortages.map(part =>
    `${part.internal_code} (disponible ${amount(part.available)}, requerido ${amount(part.required)} ${part.unit_of_measure || ''})`.replace(/ \)$/, ')')).join('; ')
  return `No hay existencias suficientes en bodega: ${detail}. No se puede marcar «Lista para ejecutar» hasta que ingresen los repuestos; la actividad queda en «Espera de repuestos».`
}
