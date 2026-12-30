// Precio por defecto de un proveedor para un repuesto o consumible.
// Usa el proveedor indicado; si no se indicó, el preferido y luego el primero con precio.
export function supplierPrice(relations, supplierId) {
  const rows = (relations || []).filter(row => row.current_price != null && row.current_price !== '')
  if (supplierId) return rows.find(row => String(row.supplier_id) === String(supplierId))?.current_price ?? null
  return (rows.find(row => row.preferred_supplier) || rows[0])?.current_price ?? null
}

// El campo se considera vacío si no tiene valor; un 0 escrito a mano se respeta.
export const emptyPrice = value => value == null || String(value).trim() === ''
