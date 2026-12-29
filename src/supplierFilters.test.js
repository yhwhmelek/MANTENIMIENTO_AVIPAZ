import assert from 'node:assert/strict'
import {EMPTY_SUPPLIER_FILTERS, filterSuppliers, nextSupplierCode} from './supplierFilters.js'

const suppliers = [
  {supplier_id: 1, supplier_code: 'PROV-001', name: 'Ferretería Andina', active: true},
  {supplier_id: 2, supplier_code: 'PROV-002', name: 'Rodamientos del Pacífico', active: false},
  {supplier_id: 3, supplier_code: null, name: 'Eléctrica Quito', active: true},
]
const ids = filters => filterSuppliers(suppliers, {...EMPTY_SUPPLIER_FILTERS, ...filters}).map(s => s.supplier_id)

assert.deepEqual(ids({}), [1, 2, 3])
assert.deepEqual(ids({search: 'ferreteria'}), [1], 'busca por nombre sin tildes ni mayúsculas')
assert.deepEqual(ids({search: 'prov-002'}), [2], 'busca por código')
assert.deepEqual(ids({search: 'electrica quito'}), [3], 'todas las palabras deben coincidir')
assert.deepEqual(ids({status: 'ACTIVE'}), [1, 3])
assert.deepEqual(ids({status: 'INACTIVE', search: 'prov'}), [2], 'los filtros se combinan')
assert.equal(nextSupplierCode([]), 'PROV-001')
assert.equal(nextSupplierCode(suppliers), 'PROV-003', 'siguiente en la secuencia')
assert.equal(nextSupplierCode([{supplier_code: 'PROV-001'}, {supplier_code: ' prov-003 '}, {supplier_code: 'ABC-002'}]), 'PROV-002', 'rellena el primer hueco')
console.log('supplierFilters OK')
