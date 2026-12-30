import assert from 'node:assert/strict'
import { emptyPrice, supplierPrice } from './supplierPrice.js'

const relations = [
  { supplier_id: 1, current_price: null },
  { supplier_id: 2, current_price: '5.7000' },
  { supplier_id: 3, current_price: '4.2500', preferred_supplier: true },
]
assert.equal(supplierPrice(relations, 2), '5.7000', 'precio del proveedor seleccionado')
assert.equal(supplierPrice(relations, '2'), '5.7000', 'acepta id como texto')
assert.equal(supplierPrice(relations, 1), null, 'proveedor sin precio no toma el de otro')
assert.equal(supplierPrice(relations, 9), null, 'proveedor no asociado')
assert.equal(supplierPrice(relations, null), '4.2500', 'sin proveedor usa el preferido')
assert.equal(supplierPrice([{ supplier_id: 4, current_price: '1.5' }], ''), '1.5', 'sin preferido usa el primero con precio')
assert.equal(supplierPrice(undefined, 2), null)
assert.ok(emptyPrice('') && emptyPrice(null) && emptyPrice(undefined) && emptyPrice('  '))
assert.ok(!emptyPrice('0') && !emptyPrice(0))
console.log('supplierPrice OK')
