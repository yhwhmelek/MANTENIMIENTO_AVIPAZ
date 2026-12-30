import assert from 'node:assert/strict'
import { isConsumableRequisition, receiptTotal, receivedInRange, spendingSummary } from './requisitionSpending.js'

const received = (id, day, items, currency = 'USD') => ({ id, status: 'RECIBIDA', receipt: { purchased_on: day, currency, items } })
const rows = [
  received(1, '2026-10-05', [{ quantity: 2, unit_cost: '10.50' }, { quantity: 1, unit_cost: '4.00' }]),
  received(2, '2026-10-20', [{ quantity: 3, unit_cost: '0.1' }]),
  received(3, '2026-11-02', [{ quantity: 1, unit_cost: '100' }]),
  { id: 4, status: 'PENDIENTE', receipt: null },
]

assert.equal(receiptTotal(rows[0]), 25)
assert.equal(receiptTotal(rows[1]), 0.3, 'redondea a centavos')
assert.equal(receiptTotal(rows[3]), null, 'una pendiente no tiene costo')
assert.deepEqual(receivedInRange(rows, '', '').map(r => r.id), [1, 2, 3])
assert.deepEqual(receivedInRange(rows, '2026-10-06', '2026-11-02').map(r => r.id), [2, 3], 'incluye los extremos')
assert.deepEqual(receivedInRange(rows, '', '2026-10-31').map(r => r.id), [1, 2])

const summary = spendingSummary(rows)
assert.deepEqual(summary.totals, [{ currency: 'USD', total: 125.3 }])
assert.deepEqual(summary.months, [
  { month: '2026-10', currency: 'USD', total: 25.3, count: 2 },
  { month: '2026-11', currency: 'USD', total: 100, count: 1 },
])
assert.deepEqual(spendingSummary([received(5, '2026-10-01', [{ quantity: 1, unit_cost: 5 }], 'EUR'), rows[0]]).totals,
  [{ currency: 'EUR', total: 5 }, { currency: 'USD', total: 25 }], 'no mezcla monedas')
const req = (...types) => ({ requisition: { items: types.map(item_type => ({ item_type })) } })
assert.equal(isConsumableRequisition(req('CONSUMIBLE')), true, 'diésel')
assert.equal(isConsumableRequisition(req('CONSUMIBLE', 'CONSUMIBLE')), true)
assert.equal(isConsumableRequisition(req('MATERIAL')), false, 'repuestos')
assert.equal(isConsumableRequisition(req('COMPRA_MENOR')), false, 'compras menores no son energía')
assert.equal(isConsumableRequisition(req()), false)
console.log('requisitionSpending OK')
