const TECH_ROLES = ['ADMIN', 'MECANICO', 'ELECTRICO', 'TECNICO']
const tech = user => TECH_ROLES.includes(user.rol)
const staff = user => user.rol !== 'OPERADOR'
const office = user => staff(user) && !['MECANICO', 'ELECTRICO', 'TECNICO'].includes(user.rol)

// Centro de informes: cada informe indica dónde se genera.
// open.section es la sección del menú; open.event/detail, si existen, abren una pestaña concreta dentro de ella.
export const REPORT_GROUPS = [
  {key: 'work', title: 'Órdenes de trabajo', reports: [
    {key: 'schedule', title: 'Cronograma de mantenimiento', code: 'PDF', description: 'Trabajos programados por semana, con responsables y horarios. Filtra por planta antes de imprimir.', access: office, open: {section: 'requests', event: 'maintenance-open-workspace', detail: 'schedule'}},
    {key: 'activities', title: 'Lista de actividades priorizadas', code: 'PDF', description: 'Backlog de solicitudes abiertas ordenado por prioridad oficial (NIC).', access: staff, open: {section: 'requests', event: 'maintenance-open-workspace', detail: 'activities'}},
    {key: 'request-sheet', title: 'Solicitud MT/02-05 o mejora técnica MT/02-08', code: 'PDF', description: 'Formato individual de una solicitud. Se imprime desde el detalle de cada solicitud.', access: () => true, open: {section: 'requests'}},
  ]},
  {key: 'planning', title: 'Planificación y preventivos', reports: [
    {key: 'week', title: 'Programación y registro semanal MT/02-03', code: 'Excel · PDF', description: 'Semana de preventivos con resultado de cada actividad y cumplimiento semanal.', access: tech, open: {section: 'calendar'}},
    {key: 'hours', title: 'Historial de mantenimientos por horas', code: 'Consulta', description: 'Servicios realizados por horómetro, por máquina y actividad.', access: tech, open: {section: 'preventive', event: 'preventive-open-element', detail: {machine_id: '', element_id: '', tab: 'hours'}}},
    {key: 'calibration', title: 'Registros de calibración', code: 'Consulta', description: 'Calibraciones registradas por instrumento y período, con su resultado y revisión.', access: tech, open: {section: 'calibration', event: 'calibration-open', detail: {tab: 'records'}}},
  ]},
  {key: 'inventory', title: 'Inventario y compras', reports: [
    {key: 'spare-reports', title: 'Repuestos por máquina, elemento o repuesto', code: 'PDF', description: 'Qué repuestos usa cada máquina o en qué máquinas se usa un repuesto; permite filtrar solo críticos.', access: staff, open: {section: 'spare-reports'}},
    {key: 'purchases', title: 'Historial de compras', code: 'PDF', description: 'Compras de repuestos por fecha, proveedor y documento.', access: staff, open: {section: 'purchases'}},
    {key: 'consumption', title: 'Historial de consumos', code: 'PDF', description: 'Repuestos consumidos por intervención y equipo.', access: staff, open: {section: 'consumption'}},
    {key: 'requisitions', title: 'Requisiciones de compra', code: 'Excel', description: 'Excel de cada requisición y sus facturas o documentos de recepción.', access: staff, open: {section: 'requisitions', event: 'requisitions-open-list'}},
  ]},
  {key: 'assets', title: 'Activos', reports: [
    {key: 'events', title: 'Historial de intervenciones', code: 'PDF', description: 'Intervenciones registradas por máquina y elemento en un período.', access: staff, open: {section: 'events'}},
    {key: 'machine-sheet', title: 'Ficha 360° de máquina', code: 'Consulta', description: 'Datos, componentes, repuestos, planes, historial y horómetro de una máquina. Ábrela con «Ver ficha».', access: staff, open: {section: 'machines'}},
  ]},
]

export function reportsFor(user, search = '') {
  const words = search.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '').split(/\s+/).filter(Boolean)
  const matches = report => {
    const text = `${report.title} ${report.description} ${report.code}`.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '')
    return words.every(word => text.includes(word))
  }
  return REPORT_GROUPS
    .map(group => ({...group, reports: group.reports.filter(report => report.access(user) && matches(report))}))
    .filter(group => group.reports.length)
}
