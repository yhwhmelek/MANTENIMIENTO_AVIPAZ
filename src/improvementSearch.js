// Búsqueda de solicitudes de mejora técnica al vincularlas a una requisición.
import { normalizeName } from './nameSearch.js'

export const improvementLabel = row =>
  `#${row.id} · ${row.request_data?.target_area || row.request_data?.description || 'Mejora técnica'}`

// Busca por número, área, descripción, propuesta, área solicitante y solicitante.
// Todas las palabras escritas deben aparecer, en cualquier orden.
export function searchImprovements(rows, query) {
  const words = normalizeName(query).replace(/^#/, '').split(' ').filter(Boolean)
  if (!words.length) return rows || []
  return (rows || []).filter(row => {
    const data = row.request_data || {}
    const text = normalizeName([`#${row.id}`, row.id, data.target_area, data.description,
      data.improvement_proposal, data.requesting_area, row.requester_name].join(' '))
    return words.every(word => text.includes(word))
  })
}
