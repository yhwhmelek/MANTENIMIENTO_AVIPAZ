import {useCallback, useEffect, useMemo, useState} from 'react'
import {AlertTriangle, CalendarClock, ClipboardCheck, Gauge, Hourglass, Inbox, PackageX, RefreshCw, ShoppingCart, Wrench} from 'lucide-react'
import {hourMeters, localDate, requestTitle, summarizeRequests, upcomingPlans} from './homeSummary'

const TECH_ROLES = ['ADMIN', 'MECANICO', 'ELECTRICO', 'TECNICO']
const STATE_LABELS = {VENCIDO: 'Vencido', PROXIMO: 'Próximo', EN_TRABAJO: 'Orden abierta', REVISAR_REFERENCIA: 'Revisar referencia', SIN_LECTURA: 'Sin lectura', AL_DIA: 'Al día'}
const LIST_LIMIT = 6

const whenLabel = days => days < 0 ? `Atrasado ${-days} d` : days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `En ${days} d`
const shortDate = iso => new Date(`${iso}T12:00`).toLocaleDateString('es-EC', {weekday: 'short', day: '2-digit', month: 'short'})
const openRequest = id => window.dispatchEvent(new CustomEvent('maintenance-open-request', {detail: id}))

export default function Home({apiUrl, token, currentUser, onNavigate}) {
  const tech = TECH_ROLES.includes(currentUser.rol)
  const isAdmin = currentUser.rol === 'ADMIN'
  const [data, setData] = useState({}), [errors, setErrors] = useState([]), [loading, setLoading] = useState(true), [updatedAt, setUpdatedAt] = useState(null)

  const load = useCallback(async signal => {
    const get = async (key, path, enabled = true) => {
      if (!enabled) return [key, undefined]
      const response = await fetch(`${apiUrl}${path}`, {headers: {Authorization: `Bearer ${token}`}, signal})
      if (!response.ok) throw new Error(key)
      return [key, await response.json()]
    }
    const results = await Promise.allSettled([
      get('requests', '/solicitudes-mantenimiento'),
      get('machines', '/maquinas'),
      get('stock', '/alertas-stock'),
      get('catalog', '/preventivos/catalogo', tech),
      get('hours', '/preventivos/estado-horas', tech),
      get('requisitions', '/requisiciones-compra/pendientes', isAdmin),
    ])
    if (signal.aborted) return
    const names = {requests: 'solicitudes', machines: 'máquinas', stock: 'alertas de stock', catalog: 'planes preventivos', hours: 'horómetros', requisitions: 'requisiciones'}
    setData(Object.fromEntries(results.filter(r => r.status === 'fulfilled').map(r => r.value)))
    setErrors(results.filter(r => r.status === 'rejected' && r.reason?.name !== 'AbortError').map(r => names[r.reason?.message] || 'datos'))
    setUpdatedAt(new Date()); setLoading(false)
  }, [apiUrl, token, tech, isAdmin])

  useEffect(() => {
    const controller = new AbortController()
    const refresh = () => load(controller.signal).catch(() => {})
    refresh()
    const timer = setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [load])

  const today = localDate(new Date())
  const summary = useMemo(() => summarizeRequests(data.requests || [], currentUser), [data.requests, currentUser])
  const upcoming = useMemo(() => upcomingPlans(data.catalog, data.machines, today), [data.catalog, data.machines, today])
  const meters = useMemo(() => hourMeters(data.hours, data.machines), [data.hours, data.machines])
  const overdue = upcoming.filter(item => item.days < 0).length + meters.filter(item => item.state === 'VENCIDO').length

  const kpis = [
    {key: 'pending', label: 'Solicitudes pendientes', value: summary.pending, icon: Inbox, go: 'requests'},
    {key: 'progress', label: 'Trabajos en proceso', value: summary.inProgress, icon: Wrench, go: 'requests'},
    {key: 'receive', label: 'Por recibir conforme', value: summary.toReceive, icon: ClipboardCheck, go: 'requests'},
    {key: 'urgent', label: 'Prioridad alta o crítica', value: summary.urgent, icon: AlertTriangle, go: 'requests', tone: summary.urgent ? 'danger' : ''},
    tech && {key: 'overdue', label: 'Preventivos vencidos', value: overdue, icon: Hourglass, go: 'preventive', tone: overdue ? 'danger' : ''},
    {key: 'stock', label: 'Repuestos bajo mínimo', value: data.stock?.length ?? '—', icon: PackageX, go: 'spare-parts', tone: data.stock?.length ? 'warning' : ''},
    isAdmin && {key: 'requisitions', label: 'Requisiciones sin recibir', value: data.requisitions?.count ?? '—', icon: ShoppingCart, go: 'requisitions'},
  ].filter(Boolean)

  const name = (currentUser.nombre_completo || currentUser.nombre || '').split(' ')[0]
  const reload = () => { setLoading(true); load(new AbortController().signal).catch(() => setLoading(false)) }

  return <section className="home-panel" aria-busy={loading}>
    <div className="page-heading"><div><p className="eyebrow">INICIO</p><h1>Hola{name ? `, ${name}` : ''}</h1><p>{new Date().toLocaleDateString('es-EC', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'})} · resumen de lo que requiere atención.</p></div>
      <button type="button" className="secondary-action home-refresh" onClick={reload} disabled={loading}><RefreshCw size={16} aria-hidden="true" /> {loading ? 'Actualizando…' : `Actualizado ${updatedAt ? updatedAt.toLocaleTimeString('es-EC', {hour: '2-digit', minute: '2-digit'}) : ''}`}</button></div>
    {errors.length > 0 && <p className="home-warning" role="alert">No se pudieron cargar: {errors.join(', ')}. El resto del panel está actualizado.</p>}

    <div className="home-kpis">{kpis.map(({key, label, value, icon: Icon, go, tone}) =>
      <button key={key} type="button" className={`home-kpi${tone ? ` ${tone}` : ''}`} onClick={() => onNavigate(go)}>
        <Icon size={20} aria-hidden="true" /><strong>{loading && !updatedAt ? '…' : value}</strong><span>{label}</span>
      </button>)}</div>

    <div className="home-grid">
      <article className="home-card">
        <header><h2>Mi trabajo</h2><button type="button" className="link-button" onClick={() => onNavigate('requests')}>Ver solicitudes</button></header>
        <WorkList title="En curso, asignados a mí" rows={summary.mine} empty="No tienes trabajos en curso." />
        {currentUser.rol !== 'USUARIO' && <WorkList title={isAdmin ? 'Pendientes por iniciar' : 'Disponibles para mi grupo'} rows={summary.available} empty="No hay trabajos disponibles." onMore={() => onNavigate('requests')} />}
        <WorkList title="Por recibir conforme" rows={summary.receive} empty="Nada pendiente de recepción." onMore={() => onNavigate('requests')} />
        {currentUser.rol === 'USUARIO' && <WorkList title="Mis solicitudes abiertas" rows={summary.own} empty="No tienes solicitudes abiertas." onMore={() => onNavigate('requests')} />}
      </article>

      {tech && <article className="home-card">
        <header><h2><CalendarClock size={18} aria-hidden="true" /> Próximos 14 días</h2><button type="button" className="link-button" onClick={() => onNavigate('calendar')}>Abrir calendario</button></header>
        <p className="home-note">Preventivos por calendario aún no publicados, incluidos los atrasados.</p>
        {upcoming.length ? <ul className="home-list">{upcoming.slice(0, 10).map(item => <li key={item.id}>
          <span className={`home-badge${item.days < 0 ? ' danger' : item.days <= 2 ? ' warning' : ''}`}>{whenLabel(item.days)}</span>
          <div><strong>{item.activity}</strong><small>{item.target} · {shortDate(item.date)}</small></div>
        </li>)}</ul> : <p className="empty-state">Sin preventivos en los próximos 14 días.</p>}
        {upcoming.length > 10 && <button type="button" className="link-button" onClick={() => onNavigate('preventive')}>Ver los {upcoming.length} en Preventivos</button>}
      </article>}

      {tech && <article className="home-card home-card-wide">
        <header><h2><Gauge size={18} aria-hidden="true" /> Horómetros</h2><button type="button" className="link-button" onClick={() => onNavigate('preventive')}>Registrar lectura</button></header>
        <p className="home-note">Avance hacia el próximo mantenimiento por horas, según la última lectura registrada.</p>
        {meters.length ? <ul className="home-meters">{meters.slice(0, 8).map(item => <li key={item.key}>
          <div className="home-meter-head"><strong>{item.machine}</strong><span className={`home-badge state-${item.state}`}>{STATE_LABELS[item.state] || item.state}</span></div>
          <small>{item.activity}</small>
          <div className="home-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.percent} aria-label={`${item.machine}: ${item.percent}%`}><span className={`state-${item.state}`} style={{width: `${item.percent}%`}} /></div>
          <small>{item.current == null ? 'Sin lectura registrada' : `${item.current} h de ${item.target} h · ${item.remaining < 0 ? `excedido ${-item.remaining} h` : `faltan ${item.remaining} h`}`}</small>
        </li>)}</ul> : <p className="empty-state">No hay planes por horas activos.</p>}
        {meters.length > 8 && <p className="home-note">Se muestran los 8 más urgentes de {meters.length}.</p>}
      </article>}
    </div>
  </section>
}

function WorkList({title, rows, empty, onMore}) {
  return <section className="home-work"><h3>{title} <span>{rows.length}</span></h3>
    {rows.length ? <ul className="home-list">{rows.slice(0, LIST_LIMIT).map(row => { const {what, where} = requestTitle(row); return <li key={row.id}>
      <button type="button" className="home-row" onClick={() => openRequest(row.id)}>
        <span className={`home-badge priority-${row.priority?.level || 'NONE'}`}>#{row.id}</span>
        <div><strong>{what}</strong><small>{[where, row.priority?.level && `Prioridad ${row.priority.level.toLowerCase()}`].filter(Boolean).join(' · ')}</small></div>
      </button></li> })}</ul> : <p className="empty-state">{empty}</p>}
    {rows.length > LIST_LIMIT && onMore && <button type="button" className="link-button" onClick={onMore}>Ver las {rows.length}</button>}
  </section>
}
