// Filtros del listado de proveedores (Inventario › Proveedores).

export const EMPTY_SUPPLIER_FILTERS = {search: '', status: ''}

const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// Busca por nombre o código; todas las palabras deben coincidir.
export function filterSuppliers(suppliers, filters) {
  const words = normalize(filters.search).split(/\s+/).filter(Boolean)
  return (suppliers || []).filter(supplier => {
    if (filters.status === 'ACTIVE' && !supplier.active) return false
    if (filters.status === 'INACTIVE' && supplier.active) return false
    if (!words.length) return true
    const text = normalize([supplier.supplier_code, supplier.name].join(' '))
    return words.every(word => text.includes(word))
  })
}

// Código automático PROV-001: primer número libre (rellena huecos) o el siguiente.
// El backend confirma y reasigna si otro usuario lo tomó antes de guardar.
export function nextSupplierCode(suppliers) {
  const used = new Set((suppliers || []).map(s => /^PROV-(\d+)$/i.exec(String(s.supplier_code ?? '').trim())?.[1]).filter(Boolean).map(Number))
  let number = 1
  while (used.has(number)) number += 1
  return `PROV-${String(number).padStart(3, '0')}`
}
