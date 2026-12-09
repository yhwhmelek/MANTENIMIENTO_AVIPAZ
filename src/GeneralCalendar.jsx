import { useCallback, useState } from 'react'
import ActivityCalendar from './ActivityCalendar'
import PreventiveMaintenance from './PreventiveMaintenance'
import { requestValidationError } from './requestValidationError'

const VIEWS = [
  ['week', 'Semana MT/02-03', 'Programación y registro semanal: publicar preventivos, reprogramar, imprimir y descargar Excel.'],
  ['month', 'Mes', 'Preventivos publicados y planificados, solicitudes programadas y calibraciones. Activa o desactiva cada fuente con los filtros.'],
]

// Planificación › Calendario: una sola pantalla para la vista semanal oficial y la vista mensual de todas las actividades.
export default function GeneralCalendar({apiUrl, token, currentUser}) {
  const [view, setView] = useState('week')
  const [visited, setVisited] = useState({week: true})
  const request = useCallback(async path => {
    const response = await fetch(`${apiUrl}${path}`, {headers: {Authorization: `Bearer ${token}`}})
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(requestValidationError(data))
    return data
  }, [apiUrl, token])
  const open = key => { setView(key); setVisited(seen => ({...seen, [key]: true})) }
  const description = VIEWS.find(([key]) => key === view)[2]

  return <section className="general-calendar">
    <div className="page-heading"><div><p className="eyebrow">PLANIFICACIÓN</p><h1>Calendario</h1><p>{description}</p></div></div>
    <nav className="spare-parts-nav" aria-label="Vistas del calendario">
      {VIEWS.map(([key, label]) => <button key={key} type="button" aria-current={view === key ? 'page' : undefined} onClick={() => open(key)}>{label}</button>)}
    </nav>
    {/* Las vistas ya abiertas se conservan para no perder la semana o el mes elegido al cambiar de pestaña. */}
    <div hidden={view !== 'week'}><PreventiveMaintenance apiUrl={apiUrl} token={token} currentUser={currentUser} tabs={['week']} embedded /></div>
    {visited.month && <div hidden={view !== 'month'}>
      <ActivityCalendar request={request} sources={['PM', 'PLAN', 'REQ', 'CAL', 'CALPLAN']}
        note="Selecciona una actividad para ver su detalle. Desde el detalle puedes abrir la solicitud, registrar la calibración o ir a Preventivos." />
    </div>}
  </section>
}
