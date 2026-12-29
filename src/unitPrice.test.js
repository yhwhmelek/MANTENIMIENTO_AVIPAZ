import assert from 'node:assert/strict'
import { formatUnitPrice, priceText } from './unitPrice.js'

assert.equal(priceText('5.7000'), '5.70')
assert.equal(priceText('1.7970'), '1.797')
assert.equal(priceText(0.045), '0.045')
assert.equal(priceText('12.3456'), '12.3456')
assert.equal(priceText(3), '3.00')
assert.equal(priceText(0), '0.00')
assert.equal(priceText(null), '')
assert.equal(priceText(''), '')
assert.equal(formatUnitPrice('5.7000'), '$5.70')
assert.equal(formatUnitPrice(null), '—')
console.log('unitPrice OK')
