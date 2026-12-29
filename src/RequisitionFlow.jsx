import { useState } from 'react'

// Flujo de una requisición: pedido → entrega prevista → recepción.
// Los administradores pueden corregir las fechas (por ejemplo, al cargar información histórica).
export default function RequisitionFlow({ row, isAdmin, apiUrl, headers, disabled, onSaved }) {
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const received = row.status === 'RECIBIDA'
  const steps = [
    ['Solicitada', row.requisition.requested_on],
    ['Entrega prevista', row.requisition.urgent ? 'Urgente' : row.requisition.delivery_on],
    ['Recibida', received ? row.receipt?.purchased_on || 'Sin fecha' : 'Pendiente'],
  ]

  function start() {
    setError('')
    setForm({ requested_on: row.requisition.requested_on || '', delivery_on: row.requisition.delivery_on || '', urgent: Boolean(row.requisition.urgent), received_on: row.receipt?.purchased_on || '' })
  }

  async function save(event) {
    event.preventDefault()
    setBusy(true); setError('')
    const payload = { requested_on: form.requested_on, urgent: form.urgent, delivery_on: form.urgent ? null : form.delivery_on || null, received_on: received ? form.received_on : null }
    try {
      const response = await fetch(`${apiUrl}/requisiciones-compra/${row.id}/flujo`, { method: 'PUT', headers, body: JSON.stringify(payload) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'No se pudieron corregir las fechas del flujo.')
      setForm(null)
      onSaved({ ...row, requisition: { ...row.requisition, requested_on: payload.requested_on, delivery_on: payload.delivery_on, urgent: payload.urgent }, receipt: received ? { ...row.receipt, purchased_on: payload.received_on } : row.receipt })
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const change = (key, value) => setForm(current => ({ ...current, [key]: value }))
  return <>
    <ol className="requisition-flow" aria-label={`Flujo de la requisición #${row.id}`}>
      {steps.map(([label, value], index) => <li key={label} className={index === 2 && !received ? 'pending' : 'done'}>
        <strong>{label}</strong><span>{value || '—'}</span>
      </li>)}
    </ol>
    {isAdmin && !form && <button type="button" className="secondary-action" disabled={disabled} onClick={start}>Corregir fechas del flujo</button>}
    {form && <form onSubmit={save}><fieldset disabled={busy || disabled} className="request-fields"><h4>Corregir fechas del flujo</h4>
      <p>Solo administradores. Respeta el orden real: pedido, entrega y recepción.{received ? ' La fecha de recepción también se aplica a las compras registradas en el inventario.' : ''}</p>
      <div className="motor-form-grid">
        <label>Fecha del pedido *<input type="date" required value={form.requested_on} onChange={e => change('requested_on', e.target.value)} /></label>
        <label className="checkbox-field">Entrega urgente<input type="checkbox" checked={form.urgent} onChange={e => change('urgent', e.target.checked)} /></label>
        {!form.urgent && <label>Fecha de entrega prevista *<input type="date" required min={form.requested_on} value={form.delivery_on} onChange={e => change('delivery_on', e.target.value)} /></label>}
        {received && <label>Fecha de recepción *<input type="date" required min={form.requested_on} value={form.received_on} onChange={e => change('received_on', e.target.value)} /></label>}
      </div>
      {error && <p className="form-message" role="alert">{error}</p>}
      <div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setForm(null)}>Cancelar</button><button className="primary-action">{busy ? 'Guardando…' : 'Guardar fechas corregidas'}</button></div>
    </fieldset></form>}
  </>
}
