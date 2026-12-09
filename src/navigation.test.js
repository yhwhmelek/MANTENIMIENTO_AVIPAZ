import assert from 'node:assert/strict'
import {NAV_GROUPS, initialSection, locate, navigationFor} from './navigation.js'

function test(name, run) { run(); console.log(`OK: ${name}`) }

const sections = groups => groups.flatMap(group => group.items.map(item => item.section))

test('cada sección aparece una sola vez en el menú', () => {
  const all = sections(NAV_GROUPS)
  assert.equal(new Set(all).size, all.length)
})

test('el operador solo ve solicitudes', () => {
  assert.deepEqual(sections(navigationFor({rol: 'OPERADOR'})), ['requests'])
})

test('categorías y usuarios son solo para administradores', () => {
  const tech = sections(navigationFor({rol: 'MECANICO'}))
  assert.ok(!tech.includes('users') && !tech.includes('categories'))
  assert.ok(tech.includes('preventive'))
  const admin = sections(navigationFor({rol: 'ADMIN'}))
  assert.ok(admin.includes('users') && admin.includes('categories'))
})

test('roles sin planificación no ven preventivos', () => {
  assert.ok(!sections(navigationFor({rol: 'USUARIO'})).includes('preventive'))
})

test('la sección inicial respeta el enlace y los permisos', () => {
  assert.equal(initialSection({rol: 'ADMIN'}, '#requisitions'), 'requisitions')
  assert.equal(initialSection({rol: 'MECANICO'}, '#users'), 'machines')
  assert.equal(initialSection({rol: 'OPERADOR'}, '#machines'), 'requests')
  assert.equal(initialSection({rol: 'ADMIN'}, ''), 'machines')
})

test('locate devuelve grupo y elemento', () => {
  const found = locate(navigationFor({rol: 'ADMIN'}), 'events')
  assert.equal(found.group.label, 'Activos')
  assert.equal(found.item.label, 'Intervenciones')
})
