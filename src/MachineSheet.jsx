import {useEffect, useRef, useState} from 'react'
import {createPortal} from 'react-dom'
import {X} from 'lucide-react'
import MachinePhoto from './MachinePhoto'
import {frequencyLabel} from './preventiveFrequency'
import {machinePlans, machineTimeline, typeLabel} from './machineSheetData'

const TECH_ROLES = ['ADMIN', 'MECANICO', 'ELECTRICO', 'TECNICO']
const STATUS = {ACTIVA: 'Activa', PARADA: 'Parada', MANTENIMIENTO: 'Mantenimiento', FUERA_SERVICIO: 'Fuera de servicio'}
const REQUEST_STATUS = {PENDIENTE: 'Pendiente', EN_PROCESO: 'En proceso', POR_RECIBIR: 'Por recibir', CERRADA: 'Cerrada', REGISTRADA: 'Registrada'}
const HOUR_STATE = {VENCIDO: 'Vencido', PROXIMO: 'Próximo', EN_TRABAJO: 'Orden abierta', REVISAR_REFERENCIA: 'Revisar referencia', SIN_LECTURA: 'Sin lectura', AL_DIA: 'Al día'}
const dash = value => value || '—'
const dateTime = value => value ? new Date(value).toLocaleString('es-EC', {dateStyle: 'medium', timeStyle: 'short'}) : '—'

// Ficha 360° de una máquina: datos, componentes, repuestos, planes, historial y horómetro en una sola ventana.
export default function MachineSheet({apiUrl, token, machine, currentUser, onClose, onEdit, onElements, onSpareParts, onHistory}) {
  const tech = TECH_ROLES.includes(currentUser.rol)
  const isAdmin = currentUser.rol === 'ADMIN'
  const [tab, setTab] = useState('data')
  const [data, setData] = useState({}), [errors, setErrors] = useState({}), [loading, setLoading] = useState(true)
  const dialog = useRef(null)
  const id = machine.machine_id

  useEffect(() => {
    const controller = new AbortController()
    const get = async (key, path) => {
      const response = await fetch(`${apiUrl}${path}`, {headers: {Authorization: `Bearer ${token}`}, signal: controller.signal})
      const body = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(typeof body.detail === 'string' ? body.detail : 'No disponible')
      return body
    }
    const sources = {
      elements: '/elementos-maquinas', spare: `/maquinas/${id}/repuestos`, requests: '/solicitudes-mantenimiento', interventions: `/intervenciones?machine_id=${id}`,
      ...(tech ? {catalog: '/preventivos/catalogo', hours: '/preventivos/estado-horas', readings: `/preventivos/horometros/historial?machine_id=${id}`} : {}),
    }
    setLoading(true)
    Promise.allSettled(Object.entries(sources).map(([key, path]) => get(key, path).then(value => [key, value]))).then(results => {
      if (controller.signal.aborted) return
      const keys = Object.keys(sources)
      setData(Object.fromEntries(results.filter(r => r.status === 'fulfilled').map(r => r.value)))
      setErrors(Object.fromEntries(results.map((r, i) => r.status === 'rejected' ? [keys[i], r.reason.message] : null).filter(Boolean)))
      setLoading(false)
    })
    return () => controller.abort()
  }, [apiUrl, token, id, tech])

  useEffect(() => { dialog.current?.focus() }, [])

  const elements = (data.elements || []).filter(element => Number(element.machine_id) === Number(id))
  const plans = machinePlans(data.catalog, machine, elements, data.hours || [])
  const timeline = machineTimeline(data.requests, data.interventions, id)
  const meters = (data.hours || []).flatMap(state => state.machines.filter(item => Number(item.machine_id) === Number(id)).map(item => ({...item, plan_id: state.plan_id, activity: state.activity, element: state.element_name})))
  const readings = data.readings || []
  const hasHours = meters.length > 0 || readings.length > 0

  const tabs = [
    ['data', 'Datos'], ['elements', `Componentes (${elements.length})`], ['spare', `Repuestos (${(data.spare || []).length})`],
    tech && ['plans', `Planes (${plans.length})`], ['history', `Historial (${timeline.length})`], tech && hasHours && ['hours', 'Horómetro'],
  ].filter(Boolean)
  const openRequest = requestId => { onClose(); window.dispatchEvent(new CustomEvent('maintenance-open-request', {detail: requestId})) }
  const openPlans = tabName => { onClose(); window.dispatchEvent(new CustomEvent('preventive-open-element', {detail: {machine_id: id, element_id: '', tab: tabName}})) }
  const LoadError = ({source}) => errors[source] ? <p role="alert" className="sheet-error">No se pudo cargar: {errors[source]}</p> : null

  return createPortal(<div className="sheet-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <aside ref={dialog} tabIndex={-1} className="machine-sheet" role="dialog" aria-modal="true" aria-labelledby="machine-sheet-title" onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
      <header className="machine-sheet-header">
        <div><p className="eyebrow">FICHA DE MÁQUINA</p><h2 id="machine-sheet-title">{machine.asset_code} · {machine.name}</h2>
          <p>{[machine.plant_name, machine.tower_name].filter(Boolean).join(' · ') || 'Sin ubicación asignada'} <span className={`sheet-chip status-${machine.status}`}>{STATUS[machine.status] || machine.status}</span>{machine.criticality && <span className="sheet-chip">Criticidad {machine.criticality.toLowerCase()}</span>}</p></div>
        <button type="button" className="sheet-close" onClick={onClose} aria-label="Cerrar ficha"><X /></button>
      </header>
      <nav className="spare-parts-nav sheet-tabs" aria-label="Secciones de la ficha">{tabs.map(([key, label]) => <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{label}</button>)}</nav>
      <div className="machine-sheet-body" aria-busy={loading}>
        {loading && <p role="status" className="field-help">Cargando ficha…</p>}

        {tab === 'data' && <div className="sheet-data">
          <dl className="sheet-fields">
            {[['Fabricante', machine.manufacturer], ['Modelo', machine.model], ['Número de serie', machine.serial_number], ['Línea de producción', machine.production_line], ['Ubicación de referencia', machine.location], ['Instalación', machine.installation_date], ['Puesta en marcha', machine.commissioning_date]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{dash(value)}</dd></div>)}
            {machine.description && <div className="sheet-wide"><dt>Descripción</dt><dd>{machine.description}</dd></div>}
            {machine.notes && <div className="sheet-wide"><dt>Notas</dt><dd className="sheet-notes">{machine.notes}</dd></div>}
          </dl>
          {machine.machine_image_path && <div className="sheet-photo"><MachinePhoto apiUrl={apiUrl} token={token} machineId={id} name={machine.name} /></div>}
          {isAdmin && <div className="sheet-actions"><button type="button" className="secondary-action" onClick={() => { onClose(); onEdit(machine) }}>Editar datos</button></div>}
        </div>}

        {tab === 'elements' && <><LoadError source="elements" />
          {elements.length ? <div className="table-scroll"><table><thead><tr><th>Código</th><th>Componente</th><th>Fabricante / modelo</th><th>Serie</th><th>Posición</th><th>Estado</th></tr></thead><tbody>
            {elements.map(element => <tr key={element.element_id}><td><strong>{dash(element.element_code)}</strong></td><td>{element.name}</td><td>{[element.manufacturer, element.model].filter(Boolean).join(' / ') || '—'}</td><td>{dash(element.serial_number)}</td><td>{dash(element.position)}</td><td>{element.active === false ? 'Inactivo' : dash(element.status)}</td></tr>)}
          </tbody></table></div> : !loading && <p className="empty-state">Esta máquina no tiene componentes registrados.</p>}
          <div className="sheet-actions"><button type="button" className="secondary-action" onClick={() => { onClose(); onElements(machine) }}>Administrar componentes</button></div></>}

        {tab === 'spare' && <><LoadError source="spare" />
          {(data.spare || []).length ? <div className="table-scroll"><table><thead><tr><th>Código</th><th>Repuesto</th><th>Marca / N.° parte</th><th>Componente</th><th>Cant.</th><th>Crítico</th></tr></thead><tbody>
            {data.spare.map(part => <tr key={part.machine_spare_part_id}><td><strong>{part.internal_code}</strong></td><td>{part.description}</td><td>{[part.brand, part.part_number].filter(Boolean).join(' / ') || '—'}</td><td>{part.element_name ? `${part.element_code ? `${part.element_code} · ` : ''}${part.element_name}` : 'Máquina completa'}</td><td>{part.quantity_required} {part.unit_of_measure || ''}</td><td>{part.is_critical ? 'Sí' : 'No'}</td></tr>)}
          </tbody></table></div> : !loading && <p className="empty-state">No hay repuestos asignados a esta máquina.</p>}
          <div className="sheet-actions"><button type="button" className="secondary-action" onClick={() => { onClose(); onSpareParts(machine) }}>{isAdmin ? 'Administrar repuestos' : 'Ver detalle de repuestos'}</button></div></>}

        {tab === 'plans' && <><LoadError source="catalog" />
          {plans.length ? <div className="table-scroll"><table><thead><tr><th>Actividad</th><th>Alcance</th><th>Frecuencia</th><th>Próximo</th><th>Estado</th></tr></thead><tbody>
            {plans.map(plan => <tr key={plan.id} className={plan.active ? '' : 'sheet-muted'}><td><strong>{plan.activity}</strong></td><td>{plan.scope}</td><td>{frequencyLabel(plan.frequency)}</td><td>{plan.next}</td><td>{!plan.active ? 'Inactivo' : plan.state ? <span className={`home-badge state-${plan.state}`}>{HOUR_STATE[plan.state] || plan.state}</span> : 'Activo'}</td></tr>)}
          </tbody></table></div> : !loading && <p className="empty-state">No hay planes preventivos que cubran esta máquina.</p>}
          <div className="sheet-actions"><button type="button" className="secondary-action" onClick={() => openPlans('plans')}>Administrar planes</button></div></>}

        {tab === 'history' && <><LoadError source="requests" /><LoadError source="interventions" />
          {!tech && <p className="field-help">Se muestran las solicitudes que tu usuario puede consultar.</p>}
          {timeline.length ? <ol className="sheet-timeline">{timeline.map(item => <li key={item.key}>
            <time>{item.date || '—'}</time>
            <div><strong>{item.kind === 'request' ? <button type="button" className="link-button" onClick={() => openRequest(item.id)}>Solicitud #{item.id}</button> : `Intervención #${item.id}`}</strong> <span className="sheet-chip">{typeLabel(item.type)}</span> <span className="sheet-chip">{REQUEST_STATUS[item.status] || item.status}</span>
              <p>{item.text}</p>{item.by && <small>{item.by}</small>}{item.eventId && <small> · Intervención #{item.eventId} (repuestos y trabajo registrados)</small>}</div>
          </li>)}</ol> : !loading && <p className="empty-state">Sin solicitudes ni intervenciones registradas.</p>}
          <div className="sheet-actions"><button type="button" className="secondary-action" onClick={() => { onClose(); onHistory(machine) }}>Registrar o ver intervenciones</button></div></>}

        {tab === 'hours' && <><LoadError source="hours" /><LoadError source="readings" />
          {meters.length > 0 && <ul className="home-meters sheet-meters">{meters.map(item => <li key={item.plan_id}>
            <div className="home-meter-head"><strong>{item.activity}</strong><span className={`home-badge state-${item.state}`}>{HOUR_STATE[item.state] || item.state}</span></div>
            {item.element && <small>{item.element}</small>}
            <small>{item.current_hours == null ? 'Sin lectura registrada' : `${item.current_hours} h · próximo a las ${item.target_hours} h · ${Number(item.remaining_hours) < 0 ? `excedido ${-Number(item.remaining_hours)} h` : `faltan ${item.remaining_hours} h`}`}</small>
          </li>)}</ul>}
          <h3 className="sheet-subtitle">Lecturas registradas</h3>
          {readings.length ? <div className="table-scroll"><table><thead><tr><th>Fecha</th><th>Horómetro acumulado</th><th>Contador del equipo</th><th>Reinicio</th></tr></thead><tbody>
            {readings.map(reading => <tr key={reading.reading_id}><td>{dateTime(reading.observed_at)}</td><td><strong>{reading.hours} h</strong></td><td>{dash(reading.counter_hours)}</td><td>{reading.counter_reset ? 'Sí' : 'No'}</td></tr>)}
          </tbody></table></div> : <p className="empty-state">Sin lecturas registradas.</p>}
          <div className="sheet-actions"><button type="button" className="secondary-action" onClick={() => openPlans('hours')}>Registrar lectura</button></div></>}
      </div>
    </aside>
  </div>, document.body)
}
