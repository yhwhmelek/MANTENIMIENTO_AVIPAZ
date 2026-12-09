import {canExecuteWork} from './workAssignment.js'

const DAY = 86400000
const OPEN = ['PENDIENTE', 'EN_PROCESO', 'POR_RECIBIR']

export const localDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (iso, days) => localDate(new Date(new Date(`${iso}T12:00`).getTime() + days * DAY))
export const daysBetween = (from, to) => Math.round((new Date(`${to}T12:00`) - new Date(`${from}T12:00`)) / DAY)

export function requestTitle(row) {
  const data = row.request_data || {}
  const preventive = data.preventive
  const what = preventive ? (data.description || 'Preventivo') : (data.failure || data.description || data.maintenance_type || 'Solicitud')
  const where = data.machine_code && data.machine_code !== 'N/A' ? `${data.machine_code} · ${data.machine_name || ''}`.trim() : (data.machine_name || data.area || data.target_area || '')
  return {what: String(what).slice(0, 120), where}
}

export function summarizeRequests(rows, user) {
  const open = rows.filter(row => OPEN.includes(row.status))
  const count = status => open.filter(row => row.status === status).length
  const urgent = open.filter(row => ['CRITICO', 'ALTO'].includes(row.priority?.level))
  const mine = open.filter(row => row.status === 'EN_PROCESO' && Number(row.assigned_to) === Number(user.id))
  const available = user.rol === 'OPERADOR' ? [] : open.filter(row => row.status === 'PENDIENTE' && canExecuteWork(row, user))
  const toReceive = open.filter(row => row.status === 'POR_RECIBIR' && (user.rol === 'ADMIN' || Number(row.requested_by) === Number(user.id)))
  return {pending: count('PENDIENTE'), inProgress: count('EN_PROCESO'), toReceive: count('POR_RECIBIR'), urgent: urgent.length, mine, available, receive: toReceive, own: open.filter(row => Number(row.requested_by) === Number(user.id))}
}

// Planes por calendario (semanas) con vencimiento dentro de la ventana, incluidos los atrasados.
export function upcomingPlans(catalog, machines, today, horizon = 14) {
  const activities = new Map((catalog?.activities || []).map(activity => [activity.id, activity]))
  const names = new Map((machines || []).map(machine => [machine.machine_id, `${machine.asset_code} · ${machine.name}`]))
  const limit = addDays(today, horizon)
  return (catalog?.plans || []).flatMap(plan => {
    const activity = activities.get(plan.activity_id)
    const frequency = plan.frequency_override || activity?.frequency
    if (!plan.active || !activity?.active || !plan.next_due || frequency?.unit === 'HORAS' || plan.next_due > limit) return []
    const target = plan.scope === 'GENERAL' ? `General${plan.route ? ` · ${plan.route}` : ''}` : (names.get(plan.machine_id) || `Máquina #${plan.machine_id}`)
    return [{id: plan.id, date: plan.next_due, activity: activity.name, target, days: daysBetween(today, plan.next_due)}]
  }).sort((a, b) => a.date.localeCompare(b.date) || a.activity.localeCompare(b.activity))
}

const ORDER = {VENCIDO: 0, PROXIMO: 1, EN_TRABAJO: 2, REVISAR_REFERENCIA: 3, SIN_LECTURA: 4, AL_DIA: 5}

export function hourMeters(states, machines) {
  const names = new Map((machines || []).map(machine => [machine.machine_id, machine.asset_code || machine.name]))
  return (states || []).flatMap(plan => plan.machines.map(machine => {
    const every = Number(machine.first_service && plan.frequency?.first_hours ? plan.frequency.first_hours : plan.frequency?.every) || 0
    const remaining = machine.remaining_hours == null ? null : Number(machine.remaining_hours)
    const percent = remaining == null || !every ? 0 : Math.max(0, Math.min(100, Math.round((every - remaining) / every * 100)))
    return {key: `${plan.plan_id}-${machine.machine_id}`, machine: names.get(machine.machine_id) || `Máquina #${machine.machine_id}`, activity: plan.activity, state: machine.state, current: machine.current_hours, target: machine.target_hours, remaining, percent}
  })).sort((a, b) => (ORDER[a.state] ?? 9) - (ORDER[b.state] ?? 9) || (a.remaining ?? 1e9) - (b.remaining ?? 1e9))
}
