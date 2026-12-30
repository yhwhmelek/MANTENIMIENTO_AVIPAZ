// Cálculos de la ficha 360° de una máquina. Sin dependencias de React para poder probarlos con node.

// Igual que el servidor (preventive_hours.hour_states): un plan general por planta cubre las máquinas de esa
// planta que no están fuera de servicio; si no, cubre todas menos las excluidas o solo las seleccionadas.
export function planCoversMachine(plan, machine) {
  if (plan.scope !== 'GENERAL') return Number(plan.machine_id) === Number(machine.machine_id)
  if (plan.plant_id) return Number(plan.plant_id) === Number(machine.plant_id) && machine.status !== 'FUERA_SERVICIO'
  if ((plan.coverage_mode || 'SELECTED') === 'ALL') return machine.status !== 'FUERA_SERVICIO' && !(plan.excluded_machine_ids || []).map(Number).includes(Number(machine.machine_id))
  return (plan.machine_ids || []).map(Number).includes(Number(machine.machine_id))
}

export function machinePlans(catalog, machine, elements = [], hourStates = []) {
  const activities = new Map((catalog?.activities || []).map(activity => [activity.id, activity]))
  const elementNames = new Map(elements.map(element => [element.element_id, `${element.element_code ? `${element.element_code} · ` : ''}${element.name}`]))
  const hours = new Map(hourStates.flatMap(state => state.machines.filter(item => Number(item.machine_id) === Number(machine.machine_id)).map(item => [state.plan_id, item])))
  return (catalog?.plans || []).filter(plan => planCoversMachine(plan, machine)).map(plan => {
    const activity = activities.get(plan.activity_id)
    const frequency = plan.frequency_override || activity?.frequency
    const hour = hours.get(plan.id)
    return {
      id: plan.id, activity: activity?.name || `Actividad #${plan.activity_id}`, general: plan.scope === 'GENERAL',
      scope: plan.scope === 'GENERAL' ? `General${plan.route ? ` · ${plan.route}` : ''}` : (elementNames.get(plan.element_id) || 'Máquina completa'),
      frequency, byHours: frequency?.unit === 'HORAS', active: Boolean(plan.active && activity?.active),
      next: frequency?.unit === 'HORAS' ? (hour ? `${hour.target_hours} h` : '—') : (plan.next_due || '—'),
      state: hour?.state || null,
    }
  }).sort((a, b) => Number(b.active) - Number(a.active) || Number(a.general) - Number(b.general) || a.activity.localeCompare(b.activity))
}

const TYPE_LABELS = {PREVENTIVO: 'Preventivo', CORRECTIVO: 'Correctivo', MEJORA_TECNICA: 'Mejora técnica', PREDICTIVO: 'Predictivo'}
export const typeLabel = type => TYPE_LABELS[type] || (type ? String(type).replace(/_/g, ' ').toLowerCase() : 'Sin tipo')

// Número de solicitud que generó una intervención ("Solicitud #12: ..."), para registros sin vínculo guardado.
const requestIdInText = text => Number(/^Solicitud #(\d+):/.exec(text || '')?.[1]) || null

// Une solicitudes de mantenimiento e intervenciones registradas en una sola línea de tiempo, de la más reciente a la más antigua.
// La intervención creada al entregar una solicitud es el mismo trabajo: se muestra solo la solicitud, con el número de intervención.
export function machineTimeline(requests, interventions, machineId) {
  const machineRequests = (requests || []).filter(row => Number(row.machine_id ?? row.request_data?.machine_id) === Number(machineId))
  const linked = new Map()
  for (const row of machineRequests) if (row.maintenance_event_id) linked.set(Number(row.maintenance_event_id), row.id)
  const requestIds = new Set(machineRequests.map(row => Number(row.id)))
  const eventOf = new Map()
  for (const event of interventions || []) {
    const fromText = requestIdInText(event.description)
    const requestId = linked.get(Number(event.maintenance_event_id)) ?? (fromText && requestIds.has(fromText) ? fromText : null)
    if (requestId != null) eventOf.set(Number(requestId), event.maintenance_event_id)
  }
  const merged = new Set(eventOf.values())
  const fromRequests = machineRequests.map(row => ({
    key: `r-${row.id}`, kind: 'request', id: row.id, date: String(row.completed_at || row.requested_at || '').slice(0, 10),
    type: row.request_data?.maintenance_type, status: row.status,
    text: row.request_data?.preventive ? (row.request_data.description || 'Orden preventiva') : (row.request_data?.failure || row.request_data?.description || 'Solicitud'),
    by: row.executor_name || row.assignee_name || row.requester_name || '',
    eventId: eventOf.get(Number(row.id)) ?? null,
  }))
  const fromEvents = (interventions || []).filter(event => !merged.has(event.maintenance_event_id)).map(event => ({
    key: `e-${event.maintenance_event_id}`, kind: 'event', id: event.maintenance_event_id, date: String(event.performed_on || '').slice(0, 10),
    type: event.maintenance_type, status: 'REGISTRADA', text: event.description || 'Intervención',
    by: event.element_name ? `${event.element_code ? `${event.element_code} · ` : ''}${event.element_name}` : '',
  }))
  return [...fromRequests, ...fromEvents].sort((a, b) => b.date.localeCompare(a.date) || b.key.localeCompare(a.key))
}
