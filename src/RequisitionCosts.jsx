import { useState } from 'react'
import { formatUnitPrice, priceText } from './unitPrice'
import { formatMoney, receiptTotal } from './requisitionSpending'

// Costos de una requisición recibida; los administradores pueden corregir los precios unitarios.
export default function RequisitionCosts({ row, isAdmin, apiUrl, headers, disabled, onSaved }) {
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const receipt = row.receipt
  const currency = receipt.currency || 'USD'
  const source = receipt.requisition_at_receipt || row.requisition
  const description = index => source.items[index]?.description || 'Ítem recibido'

  async function save(event) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const response = await fetch(`${apiUrl}/requisiciones-compra/${row.id}/costos`, {
        method: 'PUT', headers,
        body: JSON.stringify({ currency: form.currency, items: form.costs.map(unit_cost => ({ unit_cost })) }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'No se pudieron corregir los costos.')
      setForm(null)
      onSaved({ ...row, receipt: data.receipt })
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const draftTotal = form ? form.costs.reduce((total, cost, i) => total + Number(receipt.items[i].quantity) * Number(cost || 0), 0) : 0
  return <>
    {!form && <>
      {receipt.items.map((item, i) => <p key={i}>{description(i)}: {item.quantity} × {formatUnitPrice(item.unit_cost)} = <strong>{formatMoney(Number(item.quantity) * Number(item.unit_cost), currency)}</strong> · {receipt.purchase_ids?.[i] ? `Compra #${receipt.purchase_ids[i]}` : 'Servicio / actividad sin inventario'}</p>)}
      <p className="requisition-total">Total de la requisición: <strong>{formatMoney(receiptTotal(row), currency)}</strong></p>
      {isAdmin && <button type="button" className="secondary-action" disabled={disabled} onClick={() => { setError(''); setForm({ currency, costs: receipt.items.map(item => priceText(item.unit_cost)) }) }}>Corregir costos</button>}
    </>}
    {form && <form onSubmit={save}><fieldset disabled={busy || disabled} className="request-fields"><h4>Corregir costos</h4>
      <p>Solo administradores. Cambia el precio unitario; las cantidades recibidas no se modifican. Los repuestos de inventario actualizan también su compra registrada.</p>
      <div className="motor-form-grid">
        <label>Moneda *<input required pattern="[A-Z]{3}" maxLength={3} value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value.toUpperCase() }))} /></label>
        {receipt.items.map((item, i) => <label key={i}>{description(i)} · {item.quantity} — precio unitario *<input required type="number" min="0" step="0.0001" value={form.costs[i]} onChange={e => setForm(f => ({ ...f, costs: f.costs.map((cost, n) => n === i ? e.target.value : cost) }))} /></label>)}
      </div>
      <p className="requisition-total">Nuevo total: <strong>{formatMoney(draftTotal, form.currency || currency)}</strong></p>
      {error && <p className="form-message" role="alert">{error}</p>}
      <div className="modal-actions"><button type="button" className="secondary-action" onClick={() => setForm(null)}>Cancelar</button><button className="primary-action">{busy ? 'Guardando…' : 'Guardar costos corregidos'}</button></div>
    </fieldset></form>}
  </>
}
