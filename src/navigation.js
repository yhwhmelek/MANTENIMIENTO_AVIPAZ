const TECH_ROLES = ['ADMIN', 'MECANICO', 'ELECTRICO', 'TECNICO']

const can = {
  all: () => true,
  tech: user => TECH_ROLES.includes(user.rol),
  staff: user => user.rol !== 'OPERADOR',
  admin: user => user.rol === 'ADMIN',
}

// Menú lateral: cada grupo agrupa secciones existentes del Dashboard.
export const NAV_GROUPS = [
  {key: 'home', label: 'Inicio', icon: 'LayoutDashboard', items: [
    {section: 'home', label: 'Panel de inicio', access: can.staff},
  ]},
  {key: 'work', label: 'Órdenes de trabajo', icon: 'ClipboardList', items: [
    {section: 'requests', label: 'Solicitudes y trabajos', access: can.all},
  ]},
  {key: 'planning', label: 'Planificación', icon: 'CalendarClock', items: [
    {section: 'calendar', label: 'Calendario', access: can.tech},
    {section: 'preventive', label: 'Planes preventivos', access: can.tech},
    {section: 'calibration', label: 'Calibración', access: can.tech},
  ]},
  {key: 'assets', label: 'Activos', icon: 'Factory', items: [
    {section: 'plant-structure', label: 'Plantas y torres', access: can.staff},
    {section: 'machines', label: 'Máquinas', access: can.staff},
    {section: 'machine-elements', label: 'Elementos de máquinas', access: can.staff},
    {section: 'events', label: 'Intervenciones', access: can.staff},
  ]},
  {key: 'inventory', label: 'Inventario y compras', icon: 'Boxes', items: [
    {section: 'spare-parts', label: 'Repuestos', access: can.staff},
    {section: 'purchases', label: 'Compras', access: can.staff},
    {section: 'consumption', label: 'Consumos', access: can.staff},
    {section: 'consumables', label: 'Energía / consumibles', access: can.staff},
    {section: 'requisitions', label: 'Requisiciones de compra', access: can.staff},
    {section: 'suppliers', label: 'Proveedores', access: can.staff},
  ]},
  {key: 'reports', label: 'Informes', icon: 'FileBarChart', items: [
    {section: 'reports', label: 'Centro de informes', access: can.staff},
    {section: 'spare-reports', label: 'Consultas y PDF de repuestos', access: can.staff},
  ]},
  {key: 'settings', label: 'Configuración', icon: 'Settings', items: [
    {section: 'element-types', label: 'Tipos de elementos', access: can.staff},
    {section: 'categories', label: 'Categorías de repuestos', access: can.admin},
    {section: 'users', label: 'Usuarios y contactos', access: can.admin},
  ]},
]

export function navigationFor(user) {
  return NAV_GROUPS
    .map(group => ({...group, items: group.items.filter(item => item.access(user))}))
    .filter(group => group.items.length)
}

export function locate(groups, section) {
  for (const group of groups) {
    const item = group.items.find(entry => entry.section === section)
    if (item) return {group, item}
  }
  return null
}

export function defaultSection(user) {
  return user.rol === 'OPERADOR' ? 'requests' : 'home'
}

export function initialSection(user, hash) {
  const wanted = String(hash || '').replace(/^#/, '')
  return locate(navigationFor(user), wanted) ? wanted : defaultSection(user)
}
