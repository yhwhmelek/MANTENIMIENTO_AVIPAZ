// Precios unitarios: se guardan con hasta 4 decimales (p. ej. diésel $1.797/gal),
// pero se muestran con mínimo 2 y sin ceros sobrantes: 5.7000 → 5.70, 1.7970 → 1.797.

export function priceText(value) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return ''
  const fixed = Number(value).toFixed(4).replace(/0{1,2}$/, '')
  return fixed
}

export function formatUnitPrice(value) {
  const text = priceText(value)
  return text ? `$${text}` : '—'
}
