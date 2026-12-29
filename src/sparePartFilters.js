// Filtros del listado de repuestos (Inventario › Repuestos).

export const EMPTY_SPARE_PART_FILTERS = {search: '', category: '', status: '', stock: ''}

export const STOCK_FILTERS = {
  LOW: 'Bajo mínimo',
  EMPTY: 'Sin stock',
  AVAILABLE: 'Con stock',
}

const normalize = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Misma regla que /alertas-stock: activo, mínimo mayor que 0 y stock igual o inferior al mínimo.
export const isLowStock = (part, stock) => Boolean(part.active) && Number(part.minimum_stock) > 0 && stock != null && Number(stock) <= Number(part.minimum_stock)

export function filterSpareParts(parts, filters, stockById) {
  const words = normalize(filters.search).split(/\s+/).filter(Boolean)
  return (parts || []).filter(part => {
    if (filters.category && String(part.category_id) !== String(filters.category)) return false
    if (filters.status === 'ACTIVE' && !part.active) return false
    if (filters.status === 'INACTIVE' && part.active) return false
    if (filters.stock) {
      const stock = stockById?.[part.spare_part_id]
      if (stock == null) return false
      if (filters.stock === 'LOW' && !isLowStock(part, stock)) return false
      if (filters.stock === 'EMPTY' && Number(stock) > 0) return false
      if (filters.stock === 'AVAILABLE' && Number(stock) <= 0) return false
    }
    if (!words.length) return true
    const text = normalize([part.internal_code, part.description, part.brand, part.model, part.part_number, part.storage_location].join(' '))
    return words.every(word => text.includes(word))
  })
}

export const activeFilterCount = filters => Object.values(filters).filter(value => String(value).trim()).length
