import assert from 'node:assert/strict'
import { shortageMessage, stockShortages } from './planningStock.js'

const parts = [
  { spare_part_id: 1, internal_code: 'ROD-01', quantity: '2', unit_of_measure: 'UN' },
  { spare_part_id: 2, internal_code: 'BAN-05', quantity: '1', unit_of_measure: 'UN' },
  { spare_part_id: 3, internal_code: 'GRA-01', quantity: '0.5', unit_of_measure: 'KG' },
]

assert.deepEqual(stockShortages(parts, null), [], 'sin consulta de stock no bloquea')
assert.deepEqual(stockShortages([], { 1: 0 }), [], 'sin repuestos no bloquea')
const missing = stockShortages(parts, { 1: '1', 2: '4', 3: '0.5' })
assert.deepEqual(missing.map(part => [part.internal_code, part.available, part.required]), [['ROD-01', 1, 2]], 'solo el repuesto insuficiente')
assert.deepEqual(stockShortages(parts, { 1: 5, 2: 5 }).map(part => part.internal_code), ['GRA-01'], 'repuesto sin registro de stock cuenta como 0')
const message = shortageMessage(missing)
assert.match(message, /ROD-01 \(disponible 1, requerido 2 UN\)/)
assert.match(message, /Lista para ejecutar/)
assert.equal(shortageMessage([]), '')
console.log('planningStock OK')
