import assert from 'node:assert/strict'
import {REPORT_GROUPS, reportsFor} from './reportsCatalog.js'
import {NAV_GROUPS} from './navigation.js'

function test(name, run) { run(); console.log(`OK: ${name}`) }

const keys = groups => groups.flatMap(group => group.reports.map(report => report.key))

test('cada informe apunta a una sección existente del menú', () => {
  const sections = new Set(NAV_GROUPS.flatMap(group => group.items.map(item => item.section)))
  for (const group of REPORT_GROUPS) for (const report of group.reports) assert.ok(sections.has(report.open.section), report.key)
})

test('los informes respetan el rol', () => {
  const admin = keys(reportsFor({rol: 'ADMIN'}))
  assert.equal(admin.length, REPORT_GROUPS.flatMap(group => group.reports).length)
  const mechanic = keys(reportsFor({rol: 'MECANICO'}))
  assert.ok(mechanic.includes('week') && !mechanic.includes('schedule'))
  const user = keys(reportsFor({rol: 'USUARIO'}))
  assert.ok(user.includes('schedule') && !user.includes('week') && !user.includes('calibration'))
  assert.deepEqual(keys(reportsFor({rol: 'OPERADOR'})), ['request-sheet'])
})

test('la búsqueda ignora tildes y mayúsculas', () => {
  assert.deepEqual(keys(reportsFor({rol: 'ADMIN'}, 'CALIBRACION')), ['calibration'])
  assert.deepEqual(keys(reportsFor({rol: 'ADMIN'}, 'excel requisición')), ['requisitions'])
  assert.deepEqual(reportsFor({rol: 'ADMIN'}, 'zzz'), [])
})
