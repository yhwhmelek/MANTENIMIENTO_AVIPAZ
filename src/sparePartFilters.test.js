import assert from 'node:assert/strict'
import {EMPTY_SPARE_PART_FILTERS, activeFilterCount, filterSpareParts, isLowStock} from './sparePartFilters.js'

const parts = [
  {spare_part_id: 1, internal_code: 'Rod-6205', description: 'Rodamiento rígido de bolas', brand: 'SKF', model: '6205-2RS', part_number: '6205', storage_location: 'Estante A1', category_id: 1, minimum_stock: 4, active: true},
  {spare_part_id: 2, internal_code: 'BAN-A42', description: 'Banda en V', brand: 'Gates', model: 'A42', part_number: null, storage_location: 'Estante B2', category_id: 2, minimum_stock: 2, active: true},
  {spare_part_id: 3, internal_code: 'FIL-01', description: 'Filtro de aceite', brand: 'Donaldson', model: null, part_number: 'P550', storage_location: null, category_id: 1, minimum_stock: 0, active: false},
]
const stock = {1: 3, 2: 10, 3: 0}
const ids = filters => filterSpareParts(parts, {...EMPTY_SPARE_PART_FILTERS, ...filters}, stock).map(part => part.spare_part_id)

assert.deepEqual(ids({}), [1, 2, 3])
assert.deepEqual(ids({search: 'rodamiento'}), [1], 'busca en la descripción sin distinguir tildes ni mayúsculas')
assert.deepEqual(ids({search: 'rigido skf'}), [1], 'todas las palabras deben coincidir, en cualquier campo')
assert.deepEqual(ids({search: 'p550'}), [3], 'busca por número de parte')
assert.deepEqual(ids({search: 'estante b2'}), [2], 'busca por ubicación')
assert.deepEqual(ids({category: '1'}), [1, 3])
assert.deepEqual(ids({status: 'ACTIVE'}), [1, 2])
assert.deepEqual(ids({status: 'INACTIVE'}), [3])
assert.deepEqual(ids({stock: 'LOW'}), [1], 'bajo mínimo usa la regla de /alertas-stock')
assert.deepEqual(ids({stock: 'EMPTY'}), [3])
assert.deepEqual(ids({stock: 'AVAILABLE'}), [1, 2])
assert.deepEqual(ids({category: '1', stock: 'LOW'}), [1], 'los filtros se combinan')
assert.deepEqual(filterSpareParts(parts, {...EMPTY_SPARE_PART_FILTERS, stock: 'LOW'}, null), [], 'sin stock cargado no inventa resultados')
assert.equal(isLowStock(parts[2], 0), false, 'inactivos o sin mínimo no son alerta')
assert.equal(activeFilterCount({search: ' ', category: '2', status: '', stock: 'LOW'}), 2)
console.log('sparePartFilters OK')
