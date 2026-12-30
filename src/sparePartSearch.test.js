import assert from 'node:assert/strict'
import { partDetail, partLabel, searchSpareParts } from './sparePartSearch.js'

const parts = [
  { spare_part_id: 1, internal_code: 'ROD-00003', description: 'Rodamiento esférico', brand: 'SKF', model: '6205', part_number: '6205-ZZ', unit_of_measure: 'UNIDAD', element_code: 'MOT-1', element_name: 'Motor principal', position: 'Lado acople' },
  { spare_part_id: 2, internal_code: 'ROD-00004', description: 'Rodamiento esférico', brand: 'FAG', part_number: '6206-2RS', unit_of_measure: 'UNIDAD' },
  { spare_part_id: 3, internal_code: 'BAN-00001', description: 'Banda en V', brand: 'Gates', category_name: 'Transmisión' },
]
const ids = query => searchSpareParts(parts, query).map(part => part.spare_part_id)

assert.deepEqual(ids(''), [1, 2, 3])
assert.deepEqual(ids('rodamiento'), [1, 2], 'por descripción')
assert.deepEqual(ids('skf'), [1], 'por marca')
assert.deepEqual(ids('6205zz'), [1], 'número de parte sin guion')
assert.deepEqual(ids('rodamiento fag'), [2], 'varias palabras')
assert.deepEqual(ids('motor'), [1], 'por elemento de la máquina')
assert.deepEqual(ids('transmision'), [3], 'por categoría sin tilde')
assert.equal(partDetail(parts[0]), 'Marca/modelo: SKF / 6205 · N.º parte: 6205-ZZ · Unidad: UNIDAD · Elemento: MOT-1 · Motor principal (Lado acople)')
assert.equal(partDetail({}), '')
assert.equal(partLabel({ ...parts[2], active: false }), 'BAN-00001 · Banda en V (inactivo)')
console.log('sparePartSearch OK')
