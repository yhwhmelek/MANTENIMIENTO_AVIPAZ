// Destinatarios por defecto de los correos de requisiciones (envío, reenvío y confirmación de llegada).
export const DEFAULT_MAIL_TO = 'adquisiciones@avipaz.ec'
export const DEFAULT_MAIL_CC = 'compras@avipaz.ec, contabilidadgeneral@avipaz.ec, contabilidad2@avipaz.ec, epazmino@avipaz.ec, mantenimientosamanga@avipaz.ec'

export function requisitionCc(to, cc, requisition, suppliers) {
  const ids = new Set(requisition.items.map(item => item.supplier_id).filter(Boolean).map(String))
  // Una requisición compartida puede incluir precios y adjuntos de otros proveedores.
  if (ids.size > 1 || requisition.supplier === 'Varios proveedores') return cc
  const matches = suppliers.filter(s => ids.size
    ? ids.has(String(s.supplier_id))
    : requisition.supplier && s.name === requisition.supplier)
  if (matches.length !== 1) return cc
  const email = matches[0].email?.trim()
  if (!email || !/^[^@,;\s<>]+@[^@,;\s<>]+\.[^@,;\s<>]+$/.test(email)) return cc
  const recipients = (to + ',' + cc).toLowerCase().split(/[,;\s]+/)
  return recipients.includes(email.toLowerCase()) ? cc : [cc, email].filter(Boolean).join(', ')
}
