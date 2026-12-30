import assert from 'node:assert/strict'
import {machinePlans, machineTimeline, planCoversMachine} from './machineSheetData.js'

function test(name, run) { run(); console.log(`OK: ${name}`) }

const machine = {machine_id: 7, plant_id: 2, status: 'ACTIVA'}

test('cobertura de planes específicos y generales', () => {
  assert.equal(planCoversMachine({scope: 'SPECIFIC', machine_id: 7}, machine), true)
  assert.equal(planCoversMachine({scope: 'SPECIFIC', machine_id: 8}, machine), false)
  assert.equal(planCoversMachine({scope: 'GENERAL', plant_id: 2}, machine), true)
  assert.equal(planCoversMachine({scope: 'GENERAL', plant_id: 2}, {...machine, status: 'FUERA_SERVICIO'}), false)
  assert.equal(planCoversMachine({scope: 'GENERAL', plant_id: 3}, machine), false)
  assert.equal(planCoversMachine({scope: 'GENERAL', coverage_mode: 'ALL', excluded_machine_ids: [7]}, machine), false)
  assert.equal(planCoversMachine({scope: 'GENERAL', coverage_mode: 'ALL', excluded_machine_ids: [9]}, machine), true)
  assert.equal(planCoversMachine({scope: 'GENERAL', machine_ids: [7]}, machine), true)
  assert.equal(planCoversMachine({scope: 'GENERAL', machine_ids: []}, machine), false)
})

test('planes de la máquina con vencimiento por fecha u horas', () => {
  const catalog = {
    activities: [{id: 1, name: 'Cambio de aceite', active: true, frequency: {unit: 'HORAS', every: 250}}, {id: 2, name: 'Inspección', active: true, frequency: {unit: 'SEMANAS', every: 1}}],
    plans: [
      {id: 10, activity_id: 1, scope: 'SPECIFIC', machine_id: 7, element_id: 70, active: true},
      {id: 11, activity_id: 2, scope: 'SPECIFIC', machine_id: 7, active: false, next_due: '2026-12-14'},
      {id: 12, activity_id: 2, scope: 'GENERAL', plant_id: 2, route: 'Ruta A', active: true, next_due: '2026-12-10'},
      {id: 13, activity_id: 2, scope: 'SPECIFIC', machine_id: 8, active: true, next_due: '2026-12-10'},
    ],
  }
  const hourStates = [{plan_id: 10, machines: [{machine_id: 7, target_hours: '500', state: 'VENCIDO'}]}]
  const plans = machinePlans(catalog, machine, [{element_id: 70, element_code: 'T1GEN1-MOTOR', name: 'Motor'}], hourStates)
  assert.deepEqual(plans.map(plan => plan.id), [10, 12, 11])
  assert.equal(plans[0].scope, 'T1GEN1-MOTOR · Motor')
  assert.equal(plans[0].next, '500 h')
  assert.equal(plans[0].state, 'VENCIDO')
  assert.equal(plans[1].scope, 'General · Ruta A')
  assert.equal(plans[2].active, false)
})

test('historial une solicitudes e intervenciones por fecha descendente', () => {
  const requests = [
    {id: 1, machine_id: 7, requested_at: '2026-11-01T10:00:00', status: 'CERRADA', completed_at: '2026-11-03T10:00:00', request_data: {maintenance_type: 'CORRECTIVO', failure: 'Fuga'}},
    {id: 2, machine_id: 8, requested_at: '2026-11-05T10:00:00', status: 'PENDIENTE', request_data: {}},
    {id: 3, machine_id: null, requested_at: '2026-12-01T10:00:00', status: 'PENDIENTE', request_data: {machine_id: 7, maintenance_type: 'PREVENTIVO', preventive: {}, description: 'Servicio 250 h'}},
  ]
  const events = [{maintenance_event_id: 5, performed_on: '2026-11-20', maintenance_type: 'PREVENTIVO', description: 'Servicio 50 h', element_code: 'M', element_name: 'Motor'}]
  const timeline = machineTimeline(requests, events, 7)
  assert.deepEqual(timeline.map(item => item.key), ['r-3', 'e-5', 'r-1'])
  assert.equal(timeline[0].text, 'Servicio 250 h')
  assert.equal(timeline[2].date, '2026-11-03')
  assert.equal(timeline[1].by, 'M · Motor')
})

test('la intervención generada por una solicitud no se duplica en el historial', () => {
  const requests = [
    {id: 12121, machine_id: 7, maintenance_event_id: 40, requested_at: '2026-12-01T10:00:00', completed_at: '2026-12-02T10:00:00', status: 'CERRADA', request_data: {maintenance_type: 'CORRECTIVO', description: 'Cambio de rodamientos'}},
    {id: 12130, machine_id: 7, requested_at: '2026-12-05T10:00:00', completed_at: '2026-12-06T10:00:00', status: 'POR_RECIBIR', request_data: {maintenance_type: 'CORRECTIVO', description: 'Ajuste de banda'}},
  ]
  const events = [
    {maintenance_event_id: 40, performed_on: '2026-12-02', maintenance_type: 'CORRECTIVO', description: 'Solicitud #12121: Se cambiaron rodamientos'},
    {maintenance_event_id: 41, performed_on: '2026-12-06', maintenance_type: 'CORRECTIVO', description: 'Solicitud #12130: Se ajustó la banda'},
    {maintenance_event_id: 42, performed_on: '2026-12-07', maintenance_type: 'PREVENTIVO', description: 'Solicitud #999: solicitud no visible para el usuario'},
    {maintenance_event_id: 43, performed_on: '2026-11-15', maintenance_type: 'PREVENTIVO', description: 'Lubricación registrada a mano'},
  ]
  const timeline = machineTimeline(requests, events, 7)
  assert.deepEqual(timeline.map(item => item.key), ['e-42', 'r-12130', 'r-12121', 'e-43'])
  assert.equal(timeline.find(item => item.key === 'r-12121').eventId, 40, 'vínculo guardado')
  assert.equal(timeline.find(item => item.key === 'r-12130').eventId, 41, 'vínculo por el texto de la intervención')
})
