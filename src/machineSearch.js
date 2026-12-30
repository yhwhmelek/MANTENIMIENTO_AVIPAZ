// Búsqueda de máquinas por código o nombre mientras se escribe.
import { normalizeName } from './nameSearch.js'

export const machineLabel = machine => `${machine.asset_code} · ${machine.name}`

const compact = value => normalizeName(value).replace(/[^a-z0-9]/g, '')

// Todas las palabras escritas deben aparecer (en cualquier orden) en el código,
// el nombre o el área. "pel2" encuentra "PEL-2" porque se ignoran guiones y espacios.
// Primero aparecen las máquinas cuyo código coincide, luego las de nombre.
export function searchMachines(machines, query, { towerId, plantId, towers = [] } = {}) {
  const plantOf = new Map(towers.map(tower => [String(tower.tower_id), String(tower.plant_id)]))
  const scoped = (machines || []).filter(machine =>
    (!towerId || String(machine.tower_id) === String(towerId)) &&
    (!plantId || plantOf.get(String(machine.tower_id)) === String(plantId)))
  const words = normalizeName(query).split(' ').filter(Boolean)
  if (!words.length) return scoped
  const towerName = new Map(towers.map(tower => [String(tower.tower_id), tower.name]))
  return scoped
    .map(machine => {
      const code = normalizeName(machine.asset_code)
      const text = normalizeName([machine.asset_code, machine.name, towerName.get(String(machine.tower_id))].join(' '))
      const compactText = compact(text)
      if (!words.every(word => text.includes(word) || compactText.includes(compact(word)))) return null
      const first = words[0]
      const rank = code === first || compact(code) === compact(first) ? 0
        : code.startsWith(first) || compact(code).startsWith(compact(first)) ? 1
          : normalizeName(machine.name).startsWith(first) ? 2 : 3
      return { machine, rank }
    })
    .filter(Boolean)
    .sort((a, b) => a.rank - b.rank || String(a.machine.asset_code).localeCompare(String(b.machine.asset_code), 'es', { numeric: true }))
    .map(item => item.machine)
}
