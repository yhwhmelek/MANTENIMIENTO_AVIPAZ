// Búsqueda y detalle de repuestos para elegir el correcto (marca, modelo, número de parte, elemento).
import { normalizeName } from './nameSearch.js'

export const partLabel = part => `${part.internal_code} · ${part.description}${part.active === false ? ' (inactivo)' : ''}`

// Detalle en una línea: marca / modelo · N.º parte · categoría · elemento y posición de la máquina.
export function partDetail(part) {
  const brandModel = [part.brand, part.model].filter(Boolean).join(' / ')
  const element = part.element_name ? `${part.element_code ? `${part.element_code} · ` : ''}${part.element_name}` : ''
  return [
    brandModel && `Marca/modelo: ${brandModel}`,
    part.part_number && `N.º parte: ${part.part_number}`,
    part.category_name && `Categoría: ${part.category_name}`,
    part.unit_of_measure && `Unidad: ${part.unit_of_measure}`,
    element && `Elemento: ${element}${part.position ? ` (${part.position})` : ''}`,
  ].filter(Boolean).join(' · ')
}

// Todas las palabras escritas deben aparecer en código, descripción, marca, modelo, N.º parte, categoría o elemento.
// "6205zz" encuentra "6205-ZZ" porque también compara sin guiones ni espacios.
export function searchSpareParts(parts, query) {
  const words = normalizeName(query).split(' ').filter(Boolean)
  if (!words.length) return parts || []
  const compact = value => value.replace(/[^a-z0-9]/g, '')
  return (parts || []).filter(part => {
    const text = normalizeName([part.internal_code, part.description, part.brand, part.model, part.part_number,
      part.category_name, part.element_code, part.element_name, part.position].filter(Boolean).join(' '))
    const flat = compact(text)
    return words.every(word => text.includes(word) || flat.includes(compact(word)))
  })
}
