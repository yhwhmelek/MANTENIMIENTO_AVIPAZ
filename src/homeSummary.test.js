import assert from 'node:assert/strict'
import {hourMeters, requestTitle, summarizeRequests, upcomingPlans} from './homeSummary.js'

function test(name, run) { run(); console.log(`OK: ${name}`) }

const row = (id, status, extra = {}) => ({id, status, requested_by: 9, assigned_to: null, priority: null, request_data: {planning: {assignment_type: 'MECANICO'}}, ...extra})

test('resume solicitudes abiertas y el trabajo propio', () => {
  const rows = [row(1, 'PENDIENTE', {priority: {level: 'CRITICO'}}), row(2, 'EN_PROCESO', {assigned_to: 5}), row(3, 'POR_RECIBIR', {requested_by: 5}), row(4, 'CERRADA')]
  const mechanic = summarizeRequests(rows, {id: 5, rol: 'MECANICO'})
  assert.deepEqual([mechanic.pending, mechanic.inProgress, mechanic.toReceive, mechanic.urgent], [1, 1, 1, 1])
  assert.deepEqual(mechanic.mine.map(r => r.id), [2])
  assert.deepEqual(mechanic.available.map(r => r.id), [1])
  assert.deepEqual(mechanic.receive.map(r => r.id), [3])
  const electrician = summarizeRequests(rows, {id: 6, rol: 'ELECTRICO'})
  assert.deepEqual(electrician.available, [])
  assert.deepEqual(electrician.receive, [])
})

test('próximos 14 días incluye atrasados y excluye planes por horas o inactivos', () => {
  const catalog = {
    activities: [{id: 1, name: 'Engrase', active: true, frequency: {unit: 'SEMANAS', every: 1}}, {id: 2, name: 'Aceite', active: true, frequency: {unit: 'HORAS', every: 250}}],
    plans: [
      {id: 10, activity_id: 1, machine_id: 7, active: true, next_due: '2026-12-01'},
      {id: 11, activity_id: 1, machine_id: 7, active: true, next_due: '2026-12-23'},
      {id: 12, activity_id: 1, machine_id: 7, active: true, next_due: '2026-12-24'},
      {id: 13, activity_id: 2, machine_id: 7, active: true, next_due: '2026-12-10'},
      {id: 14, activity_id: 1, machine_id: 7, active: false, next_due: '2026-12-10'},
      {id: 15, activity_id: 1, scope: 'GENERAL', route: 'Santa fe', active: true, next_due: '2026-12-10'},
    ],
  }
  const list = upcomingPlans(catalog, [{machine_id: 7, asset_code: 'T1GEN1', name: 'Generador'}], '2026-12-09')
  assert.deepEqual(list.map(item => item.id), [10, 15, 11])
  assert.equal(list[0].days, -8)
  assert.equal(list[0].target, 'T1GEN1 · Generador')
  assert.equal(list[1].target, 'General · Santa fe')
})

test('horómetros ordenados por urgencia con porcentaje acotado', () => {
  const states = [{plan_id: 1, activity: 'Aceite', frequency: {every: 250, first_hours: 50}, machines: [
    {machine_id: 1, state: 'AL_DIA', current_hours: '100', target_hours: '250', remaining_hours: '150'},
    {machine_id: 2, state: 'VENCIDO', current_hours: '537.4', target_hours: '500', remaining_hours: '-37.4'},
    {machine_id: 3, state: 'PROXIMO', first_service: true, current_hours: '45', target_hours: '50', remaining_hours: '5'},
  ]}]
  const bars = hourMeters(states, [{machine_id: 2, asset_code: 'T1GEN1'}])
  assert.deepEqual(bars.map(bar => bar.state), ['VENCIDO', 'PROXIMO', 'AL_DIA'])
  assert.equal(bars[0].percent, 100)
  assert.equal(bars[0].machine, 'T1GEN1')
  assert.equal(bars[1].percent, 90)
  assert.equal(bars[2].percent, 40)
})

test('título legible de una solicitud', () => {
  assert.deepEqual(requestTitle({request_data: {failure: 'Fuga', machine_code: 'M1', machine_name: 'Molino'}}), {what: 'Fuga', where: 'M1 · Molino'})
  assert.deepEqual(requestTitle({request_data: {description: 'Iluminación', machine_code: 'N/A', machine_name: 'CODIFICADO'}}), {what: 'Iluminación', where: 'CODIFICADO'})
})
