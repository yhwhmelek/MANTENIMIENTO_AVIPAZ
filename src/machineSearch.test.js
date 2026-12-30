import assert from 'node:assert/strict'
import { machineLabel, searchMachines } from './machineSearch.js'

const towers = [
  { tower_id: 1, plant_id: 10, name: 'Peletizado' },
  { tower_id: 2, plant_id: 10, name: 'Molienda' },
  { tower_id: 3, plant_id: 20, name: 'Caldero' },
]
const machines = [
  { machine_id: 1, tower_id: 1, asset_code: 'PEL-2', name: 'Peletizadora CPM 2' },
  { machine_id: 2, tower_id: 1, asset_code: 'PEL-1', name: 'Peletizadora CPM 1' },
  { machine_id: 3, tower_id: 2, asset_code: 'MOL-1', name: 'Molino de martillos' },
  { machine_id: 4, tower_id: 3, asset_code: 'CAL-1', name: 'Caldero pirotubular' },
  { machine_id: 5, tower_id: 2, asset_code: 'TRA-7', name: 'Transportador a molino' },
]
const ids = (query, scope) => searchMachines(machines, query, { towers, ...scope }).map(m => m.machine_id)

assert.deepEqual(ids(''), [1, 2, 3, 4, 5], 'sin texto muestra todas')
assert.deepEqual(ids('peletizadora'), [2, 1], 'busca por nombre y ordena por código')
assert.deepEqual(ids('pel2'), [1], 'ignora guiones en el código')
assert.deepEqual(ids('mol'), [3, 5], 'primero coincide el código, luego el nombre')
assert.deepEqual(ids('martillos molino'), [3], 'palabras en cualquier orden')
assert.deepEqual(ids('CALDERÓ'), [4], 'ignora tildes y mayúsculas')
assert.deepEqual(ids('molienda'), [3, 5], 'busca por área')
assert.deepEqual(ids('', { plantId: 20 }), [4], 'filtra por planta')
assert.deepEqual(ids('mol', { towerId: 1 }), [], 'filtra por área')
assert.deepEqual(ids('cpm molino'), [], 'todas las palabras deben coincidir')
assert.equal(machineLabel(machines[0]), 'PEL-2 · Peletizadora CPM 2')
console.log('machineSearch OK')
